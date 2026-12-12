from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import check_db_health, close_db, get_db, init_db
from app.routers import auth as auth_router
from app.routers import contacts as contacts_router
from app.routers import conversations as conversations_router
from app.routers import messages as messages_router
from app.routers import users as users_router
from app.routers import ws as ws_router
from app.schemas.common import DatabaseHealth, HealthResponse


def create_app(manage_db_lifecycle: bool = True) -> FastAPI:
    @asynccontextmanager
    async def app_lifespan(_app: FastAPI):
        settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        (settings.UPLOAD_DIR / "avatars").mkdir(parents=True, exist_ok=True)
        (settings.UPLOAD_DIR / "attachments").mkdir(parents=True, exist_ok=True)
        if manage_db_lifecycle:
            await init_db()
        yield
        if manage_db_lifecycle:
            await close_db()

    app = FastAPI(
        title=settings.APP_NAME,
        version="0.1.0",
        lifespan=app_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
	        allow_origin_regex=r"^https://signal-clone-scaler(?:-[a-z0-9-]+)?-ria2859beai24-6046s-projects\.vercel\.app$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router.router, prefix=settings.API_V1_PREFIX)
    app.include_router(users_router.router, prefix=settings.API_V1_PREFIX)
    app.include_router(contacts_router.router, prefix=settings.API_V1_PREFIX)
    app.include_router(conversations_router.router, prefix=settings.API_V1_PREFIX)
    app.include_router(messages_router.router, prefix=settings.API_V1_PREFIX)
    app.include_router(ws_router.router, prefix=settings.API_V1_PREFIX)

    @app.get(
        f"{settings.API_V1_PREFIX}/health",
        response_model=HealthResponse,
        tags=["system"],
    )
    async def health_check(db: AsyncSession = Depends(get_db)) -> HealthResponse:
        db_info = await check_db_health(db)
        return HealthResponse(
            status="ok",
            environment=settings.ENVIRONMENT,
            database=DatabaseHealth(**db_info),
        )

    return app


app = create_app()
