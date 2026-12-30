"""A limit on how often one person may start a drift run.

Kept in memory: the API is one process, and a restart may forget.
"""

import math
import threading
import time
from collections import deque
from collections.abc import Callable

from service.auth import User

WINDOW_S = 600
PER_PERSON = 10
# many visitors share one demo login, so their limit is for all of them together
PER_DEMO_LOGIN = 60


def limit_for(user: User) -> int:
    """The seeded demo logins (``scripts/seed.py``) get the higher limit."""
    demo = user.email.startswith("demo-") and user.email.endswith("@example.com")
    return PER_DEMO_LOGIN if demo else PER_PERSON


class RateLimiter:
    """Counts each person's runs over the last ``window_s`` seconds."""

    def __init__(
        self, window_s: float = WINDOW_S, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.window_s = window_s
        self.clock = clock
        self._used: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def take(self, user: User) -> int | None:
        """Count one run, or return how many seconds to wait. A refusal is not counted."""
        with self._lock:
            now = self.clock()
            used = self._used.setdefault(user.id, deque())
            while used and now - used[0] >= self.window_s:
                used.popleft()
            if len(used) >= limit_for(user):
                return max(1, math.ceil(used[0] + self.window_s - now))
            used.append(now)
            return None
