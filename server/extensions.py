import os

from flask import request
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_limiter import Limiter
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy


def visitor_address():
    """The address to count requests by.

    On Render every request reaches the app from Render's own proxy, so counting by the
    connection would put all visitors under one shared limit. Cloudflare, in front of Render,
    sets CF-Connecting-IP and replaces whatever the caller sent under that name. Anywhere else
    the header proves nothing, so it is ignored.
    """
    if os.getenv("RENDER"):
        return request.headers.get("CF-Connecting-IP") or request.remote_addr
    return request.remote_addr


db = SQLAlchemy()
migrate = Migrate()
jwt = JWTManager()
# One phone network can put many people behind one address, so these are generous. Sign-in and
# imports have their own, much lower limits.
limiter = Limiter(key_func=visitor_address, default_limits=["5000 per day", "600 per hour"])
cors = CORS()


def init_extensions(app):
    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    limiter.init_app(app)
    allowed_origins = [
        origin.strip() for origin in app.config.get("CORS_ORIGINS", "").split(",") if origin.strip()
    ]
    cors.init_app(
        app, resources={r"/api/*": {"origins": allowed_origins}}, supports_credentials=True
    )
