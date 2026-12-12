import io
import re
import uuid
import zipfile
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

from app.core.config import settings

MAX_AVATAR_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_IMAGE_PIXELS = 40_000_000
ALLOWED_IMAGE_FORMATS = {
    "PNG": ("png", "image/png"),
    "JPEG": ("jpg", "image/jpeg"),
    "WEBP": ("webp", "image/webp"),
    "GIF": ("gif", "image/gif"),
}
ALLOWED_AVATAR_MIMES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
}
ALLOWED_ATTACHMENT_TYPES = {
    ".png": ("image/png", "PNG"),
    ".jpg": ("image/jpeg", "JPEG"),
    ".jpeg": ("image/jpeg", "JPEG"),
    ".webp": ("image/webp", "WEBP"),
    ".gif": ("image/gif", "GIF"),
    ".pdf": ("application/pdf", None),
    ".txt": ("text/plain", None),
    ".csv": ("text/csv", None),
    ".doc": ("application/msword", None),
    ".docx": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", None),
    ".xls": ("application/vnd.ms-excel", None),
    ".xlsx": ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", None),
    ".ppt": ("application/vnd.ms-powerpoint", None),
    ".pptx": ("application/vnd.openxmlformats-officedocument.presentationml.presentation", None),
    ".zip": ("application/zip", None),
}


async def _read_bounded_upload(upload_file: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload_file.read(64 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


async def save_avatar_file(upload_file: UploadFile) -> str:
    if upload_file.content_type and upload_file.content_type.lower() not in ALLOWED_AVATAR_MIMES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PNG, JPEG, WEBP, and GIF images are supported for avatars.",
        )

    data = await _read_bounded_upload(upload_file, MAX_AVATAR_BYTES)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded avatar file is empty.",
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            img_format = (img.format or "").upper()
            if img.width * img.height > MAX_IMAGE_PIXELS:
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail="Image dimensions exceed the maximum allowed pixel count.",
                )
            img.verify()
    except Image.DecompressionBombError:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Image dimensions exceed the maximum allowed pixel count.",
        )
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Invalid or corrupted image file.",
        )

    if img_format not in ALLOWED_IMAGE_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported image format. Use PNG, JPEG, WEBP, or GIF.",
        )

    ext, _mime = ALLOWED_IMAGE_FORMATS[img_format]
    avatars_dir = settings.UPLOAD_DIR / "avatars"
    avatars_dir.mkdir(parents=True, exist_ok=True)

    filename = f"{uuid.uuid4()}.{ext}"
    dest_path = avatars_dir / filename
    dest_path.write_bytes(data)
    return filename


async def save_attachment_file(
    upload_file: UploadFile,
) -> tuple[str, str, str, int | None, int | None, int]:
    raw_name = (upload_file.filename or "attachment").replace("\\", "/").rsplit("/", 1)[-1]
    original_filename = "".join(
        char for char in raw_name.strip() if char.isprintable() and char not in "\r\n"
    )[:255]
    if not original_filename:
        original_filename = "attachment"

    extension = Path(original_filename).suffix.lower()
    allowed = ALLOWED_ATTACHMENT_TYPES.get(extension)
    if allowed is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="This file type is not supported.",
        )

    expected_mime, expected_image_format = allowed
    content_type = (upload_file.content_type or "").lower().split(";", 1)[0].strip()
    accepted_mimes = {expected_mime, "application/octet-stream"}
    if extension in {".jpg", ".jpeg"}:
        accepted_mimes.add("image/jpg")
    if content_type and content_type not in accepted_mimes:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="The file content type does not match its extension.",
        )

    data = await _read_bounded_upload(upload_file, settings.max_upload_bytes)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded attachment is empty.",
        )

    width: int | None = None
    height: int | None = None
    if expected_image_format is not None:
        try:
            with Image.open(io.BytesIO(data)) as img:
                image_format = (img.format or "").upper()
                width, height = img.size
                if width * height > MAX_IMAGE_PIXELS:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail="Image dimensions exceed the maximum allowed pixel count.",
                    )
                img.verify()
        except Image.DecompressionBombError:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="Image dimensions exceed the maximum allowed pixel count.",
            )
        except (UnidentifiedImageError, OSError, ValueError):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Invalid or corrupted image attachment.",
            )
        if image_format != expected_image_format:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="The image content does not match its extension.",
            )
    elif extension == ".pdf" and not data.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Invalid PDF attachment.",
        )
    elif extension in {".docx", ".xlsx", ".pptx", ".zip"}:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                entries = set(archive.namelist())
        except (zipfile.BadZipFile, OSError):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Invalid archive attachment.",
            )
        required_entry = {
            ".docx": "word/document.xml",
            ".xlsx": "xl/workbook.xml",
            ".pptx": "ppt/presentation.xml",
        }.get(extension)
        if required_entry and (
            "[Content_Types].xml" not in entries or required_entry not in entries
        ):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Invalid Office document attachment.",
            )
    elif extension in {".doc", ".xls", ".ppt"} and not data.startswith(
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
    ):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Invalid Office document attachment.",
        )
    elif extension in {".txt", ".csv"}:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Text attachments must use UTF-8 encoding.",
            )
        if any(ord(char) < 32 and char not in "\t\n\r\f" for char in text):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Text attachments contain unsupported control characters.",
            )

    filename = f"{uuid.uuid4().hex}{extension}"
    attachments_dir = settings.UPLOAD_DIR / "attachments"
    attachments_dir.mkdir(parents=True, exist_ok=True)
    (attachments_dir / filename).write_bytes(data)
    return filename, original_filename, expected_mime, width, height, len(data)


def resolve_safe_attachment_path(filename: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{32}\.[a-z0-9]{1,8}", filename):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid attachment identifier.",
        )
    attachments_dir = (settings.UPLOAD_DIR / "attachments").resolve()
    target = (attachments_dir / filename).resolve()
    if target.parent != attachments_dir or not target.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attachment not found.",
        )
    return target


def delete_attachment_file(filename: str) -> None:
    if not re.fullmatch(r"[0-9a-f]{32}\.[a-z0-9]{1,8}", filename):
        return
    attachments_dir = (settings.UPLOAD_DIR / "attachments").resolve()
    target = (attachments_dir / filename).resolve()
    if target.parent == attachments_dir and target.is_file():
        target.unlink(missing_ok=True)


def resolve_safe_avatar_path(filename: str) -> Path:
    if not filename or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid avatar filename.",
        )
    avatars_dir = (settings.UPLOAD_DIR / "avatars").resolve()
    target = (avatars_dir / filename).resolve()
    if target.parent != avatars_dir or not target.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Avatar not found.",
        )
    return target


def delete_avatar_by_url(avatar_url: str | None) -> None:
    if not avatar_url:
        return
    filename = avatar_url.rsplit("/", 1)[-1]
    if not filename or "/" in filename or "\\" in filename or ".." in filename:
        return
    avatars_dir = (settings.UPLOAD_DIR / "avatars").resolve()
    target = (avatars_dir / filename).resolve()
    if target.parent == avatars_dir and target.is_file():
        target.unlink(missing_ok=True)
