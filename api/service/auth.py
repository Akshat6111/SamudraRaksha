"""Check the Supabase login token and the user's role.

The role comes from our own profiles data, never from the token's ``user_metadata``, which a
user can edit.
"""

from collections.abc import Callable
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from service.settings import Settings

AUDIENCE = "authenticated"
PUBLIC_KEY_ALGORITHMS = ("ES256", "RS256")
SECRET_ALGORITHM = "HS256"
# Supabase's clock and ours never agree exactly; without this a token used at once can look as
# if it was issued in the future.
CLOCK_LEEWAY_S = 10


@dataclass(frozen=True)
class User:
    """A signed-in person and their role."""

    id: str
    role: str
    email: str = ""  # from the signed token


class Verifier:
    """Verifies tokens with Supabase's public keys, or with the older shared secret."""

    def __init__(
        self, supabase_url: str, secret: str = "", jwks: jwt.PyJWKClient | None = None
    ) -> None:
        self.issuer = f"{supabase_url}/auth/v1"
        self.secret = secret
        self.jwks = jwks or jwt.PyJWKClient(f"{self.issuer}/.well-known/jwks.json", timeout=5)

    @classmethod
    def from_settings(cls, settings: Settings) -> "Verifier | None":
        """None when no Supabase project is configured, so every login is then refused."""
        if not settings.supabase_url:
            return None
        return cls(settings.supabase_url, settings.jwt_secret)

    def claims(self, token: str) -> dict:
        """The token's claims; raises ``jwt.PyJWTError`` if the token cannot be trusted."""
        algorithm = jwt.get_unverified_header(token).get("alg")
        # the key and the allowed algorithms are chosen together, so one cannot pose as the other
        if algorithm == SECRET_ALGORITHM and self.secret:
            key, allowed = self.secret, [SECRET_ALGORITHM]
        elif algorithm in PUBLIC_KEY_ALGORITHMS:
            key = self.jwks.get_signing_key_from_jwt(token).key
            allowed = list(PUBLIC_KEY_ALGORITHMS)
        else:
            raise jwt.InvalidAlgorithmError(f"algorithm {algorithm} is not accepted")
        claims = jwt.decode(
            token,
            key,
            algorithms=allowed,
            audience=AUDIENCE,
            issuer=self.issuer,
            leeway=CLOCK_LEEWAY_S,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
        return claims


_bearer = HTTPBearer(auto_error=False)


def require_role(*roles: str) -> Callable[..., User]:
    """A dependency that lets through only signed-in users with one of ``roles``.

    It reads ``app.state.verifier`` and ``app.state.store``.
    """

    def check(
        request: Request,
        credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),  # noqa: B008
    ) -> User:
        verifier: Verifier | None = request.app.state.verifier
        if verifier is None:
            raise HTTPException(503, "login is not configured on this server")
        if credentials is None:
            raise _unauthorised("sign in first")
        try:
            claims = verifier.claims(credentials.credentials)
        except jwt.PyJWKClientConnectionError:
            raise HTTPException(503, "cannot reach the login service; try again") from None
        except jwt.PyJWTError:
            raise _unauthorised("the sign-in is not valid or has expired") from None
        user_id = claims["sub"]
        role = request.app.state.store.role_of(user_id)
        if role not in roles:
            raise HTTPException(403, "your role cannot do this")
        return User(user_id, role, claims.get("email") or "")

    return check


def _unauthorised(detail: str) -> HTTPException:
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})
