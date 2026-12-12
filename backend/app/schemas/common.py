from pydantic import BaseModel


class DatabaseHealth(BaseModel):
    connected: bool
    foreign_keys: bool
    journal_mode: str


class HealthResponse(BaseModel):
    status: str
    environment: str
    database: DatabaseHealth
