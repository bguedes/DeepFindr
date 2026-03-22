"""
Bucket SQLAlchemy model — schema SQLite (Story 7.1)
SQLite = source de vérité pour les métadonnées buckets.
Buckets V1 : entités pures sans relation FK vers Source (ajoutée en Story 7.2).

Schema :
buckets(id, name, created_at)
"""
from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from models.source import Base


class Bucket(Base):
    __tablename__ = "buckets"

    id: Mapped[str] = mapped_column(String, primary_key=True)            # UUID4
    name: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
