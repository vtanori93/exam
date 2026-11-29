class ServiceError(Exception):
    retry_after: int | None = None
    status = 500
    message = "Ocurrió un error interno."


class MissingCustomer(ServiceError):
    status = 404
    message = "El cliente no existe."


class DuplicateEmail(ServiceError):
    status = 409
    message = "Ya existe un cliente con ese correo."


class Unauthorized(ServiceError):
    status = 401
    message = "Credenciales inválidas o sesión vencida."


class CustomerFeedUnavailable(ServiceError):
    status = 503
    message = "Las actualizaciones en tiempo real no están disponibles."
