from hashlib import sha256

from redis import Redis
from redis.exceptions import RedisError

from backend.shared.errors import ServiceError

WINDOW_SECONDS = 60
ACCOUNT_LIMIT = 12
GLOBAL_LIMIT = 120


class LoginThrottled(ServiceError):
    status = 429
    message = "Demasiados intentos de acceso. Intenta de nuevo en un minuto."
    retry_after = WINDOW_SECONDS


class ThrottleUnavailable(ServiceError):
    status = 503
    message = "El servicio de inicio de sesión no está disponible. Intenta de nuevo."


class RedisLoginThrottle:
    def __init__(self, client: Redis) -> None:
        self.client = client

    def _take(self, key: str, limit: int) -> None:
        result = self.client.increx(key, ubound=limit, ex=WINDOW_SECONDS, enx=True)
        if not isinstance(result, list) or len(result) != 2 or result[1] not in (0, 1):
            raise ThrottleUnavailable
        if result[1] == 0:
            raise LoginThrottled

    def acquire(self, username: str) -> None:
        subject = sha256(username.encode()).hexdigest()
        try:
            self._take("login:global", GLOBAL_LIMIT)
            self._take(f"login:user:{subject}", ACCOUNT_LIMIT)
        except RedisError as exc:
            raise ThrottleUnavailable from exc

    def check_health(self) -> None:
        try:
            self.client.ping()
        except RedisError as exc:
            raise ThrottleUnavailable from exc
