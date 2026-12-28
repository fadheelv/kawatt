"""The app for hosts without background workers, such as Vercel. Visits drive the replay."""

from kawatt.config import Settings
from kawatt.main import create_app

app = create_app(Settings(replay_on_visit=True, ingest_api_key=None))
