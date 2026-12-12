import asyncio
import logging
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = defaultdict(set)
        self._session_connections: dict[str, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    @property
    def online_user_ids(self) -> set[str]:
        return {uid for uid, sockets in self._connections.items() if sockets}

    def is_online(self, user_id: str) -> bool:
        return bool(self._connections.get(user_id))

    async def connect(
        self, user_id: str, session_id: str, websocket: WebSocket
    ) -> bool:
        await websocket.accept()
        async with self._lock:
            was_online = bool(self._connections[user_id])
            self._connections[user_id].add(websocket)
            self._session_connections[session_id].add(websocket)
        return not was_online

    async def disconnect(
        self, user_id: str, session_id: str, websocket: WebSocket
    ) -> bool:
        async with self._lock:
            session_sockets = self._session_connections.get(session_id)
            if session_sockets:
                session_sockets.discard(websocket)
                if not session_sockets:
                    self._session_connections.pop(session_id, None)
            sockets = self._connections.get(user_id)
            if not sockets:
                return False
            sockets.discard(websocket)
            if not sockets:
                self._connections.pop(user_id, None)
                return True
            return False

    async def close_session(self, session_id: str) -> None:
        async with self._lock:
            sockets = list(self._session_connections.get(session_id, ()))
        for websocket in sockets:
            try:
                await websocket.close(code=1008, reason="Session revoked")
            except RuntimeError as exc:
                logger.debug("Could not close revoked websocket cleanly: %s", exc)

    async def send_to_user(self, user_id: str, event: dict[str, Any]) -> None:
        sockets = list(self._connections.get(user_id, ()))
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(event)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                user_sockets = self._connections.get(user_id)
                if user_sockets:
                    for ws in dead:
                        user_sockets.discard(ws)
                    if not user_sockets:
                        self._connections.pop(user_id, None)
                for session_id, session_sockets in list(
                    self._session_connections.items()
                ):
                    for ws in dead:
                        session_sockets.discard(ws)
                    if not session_sockets:
                        self._session_connections.pop(session_id, None)

    async def send_to_users(
        self,
        user_ids: list[str] | set[str],
        event: dict[str, Any],
        exclude_user_id: str | None = None,
    ) -> None:
        targets = [uid for uid in set(user_ids) if uid != exclude_user_id]
        if not targets:
            return
        await asyncio.gather(*(self.send_to_user(uid, event) for uid in targets))


ws_manager = ConnectionManager()
