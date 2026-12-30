from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .service_access import install as install_service_access
from .observability import install as install_telemetry
from .routers.abby import router as abby_router
from .routers.clinical_nlp import router as clinical_nlp_router
from .routers.copilot import router as copilot_router
from .routers.decision_support import router as decision_support_router
from .routers.decisions import router as decisions_router
from .routers.embeddings import router as embeddings_router
from .routers.health import router as health_router
from .routers.fingerprint import router as fingerprint_router
from .routers.imaging import router as imaging_router
from .routers.similarity import router as similarity_router
from .services import gemini


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await gemini.close()


app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    docs_url="/api/ai/docs",
    openapi_url="/api/ai/openapi.json",
    lifespan=lifespan,
)

install_service_access(app)
install_telemetry(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://aurora.acumenus.net", "http://localhost:5175"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router, prefix="/api/ai")
app.include_router(abby_router, prefix="/api/ai/abby")
app.include_router(decisions_router, prefix="/api/ai/abby")
app.include_router(embeddings_router, prefix="/api/ai")
app.include_router(clinical_nlp_router, prefix="/api/ai")
app.include_router(decision_support_router, prefix="/api/ai")
app.include_router(similarity_router, prefix="/api/ai")
app.include_router(copilot_router, prefix="/api/ai")
app.include_router(imaging_router, prefix="/api/ai")
app.include_router(fingerprint_router, prefix="/api/ai")
