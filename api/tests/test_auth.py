"""Tests for the login check: which tokens and roles get through."""

import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from service.auth import User, Verifier, require_role
from service.settings import Settings

URL = "https://project.example"
SECRET = "a-test-secret-that-is-long-enough-for-hs256"
PRIVATE = ec.generate_private_key(ec.SECP256R1())


class Keys:
    """Stands in for Supabase's published keys."""

    def get_signing_key_from_jwt(self, token: str) -> SimpleNamespace:
        return SimpleNamespace(key=PRIVATE.public_key())


def token(key: object = SECRET, algorithm: str = "HS256", **changes: object) -> str:
    claims = {
        "sub": "u1",
        "aud": "authenticated",
        "iss": f"{URL}/auth/v1",
        "exp": int(time.time()) + 60,
    } | changes
    return jwt.encode({k: v for k, v in claims.items() if v is not None}, key, algorithm)


def client(verifier: Verifier | None, role: str | None = "controller") -> TestClient:
    app = FastAPI()
    app.state.verifier = verifier
    app.state.store = SimpleNamespace(role_of=lambda user_id: role)

    @app.get("/only")
    def only(user: User = Depends(require_role("controller"))) -> str:  # noqa: B008
        return user.id

    return TestClient(app)


def get(api: TestClient, bearer: str | None) -> int:
    headers = {"Authorization": f"Bearer {bearer}"} if bearer else {}
    return api.get("/only", headers=headers).status_code


VERIFIER = Verifier(URL, SECRET, jwks=Keys())


def test_a_good_token_gets_through() -> None:
    assert get(client(VERIFIER), token()) == 200
    assert get(client(VERIFIER), token(PRIVATE, "ES256")) == 200


@pytest.mark.parametrize(
    "bad",
    [
        None,
        "not-a-token",
        token(exp=int(time.time()) - 60),
        token(exp=None),
        token("another-secret-that-is-long-enough-too-ok"),
        token(aud="anon"),
        token(iss="https://other.example/auth/v1"),
        token(sub=None),
        token(None, "none"),
        token(ec.generate_private_key(ec.SECP256R1()), "ES256"),
    ],
)
def test_bad_tokens_are_refused(bad: str | None) -> None:
    assert get(client(VERIFIER), bad) == 401


def test_a_clock_a_few_seconds_apart_is_allowed_but_not_minutes() -> None:
    assert get(client(VERIFIER), token(iat=int(time.time()) + 5)) == 200
    assert get(client(VERIFIER), token(iat=int(time.time()) + 120)) == 401


def test_the_shared_secret_is_refused_when_not_configured() -> None:
    assert get(client(Verifier(URL, jwks=Keys())), token()) == 401


@pytest.mark.parametrize("role", ["searcher", "family", None])
def test_other_roles_are_refused(role: str | None) -> None:
    assert get(client(VERIFIER, role), token()) == 403


def test_a_role_claimed_in_the_token_is_ignored() -> None:
    forged = token(user_metadata={"role": "controller"}, role="controller")
    assert get(client(VERIFIER, "family"), forged) == 403


def test_without_a_supabase_project_nobody_gets_in() -> None:
    verifier = Verifier.from_settings(Settings.from_env({}))
    assert verifier is None
    assert get(client(verifier), token()) == 503


def test_settings_are_read_from_the_environment() -> None:
    got = Settings.from_env(
        {"SUPABASE_URL": f"{URL}/", "CORS_ORIGINS": "https://a.example/, https://b.example"}
    )
    assert got.supabase_url == URL
    assert got.cors_origins == ("https://a.example", "https://b.example")
    assert got.forcing_path is None
