import os
import uvicorn
from app.config import HOST, PORT

if __name__ == "__main__":
    reload_flag = os.getenv("UVICORN_RELOAD", "false").lower() == "true"
    print(f"\n=======================================================")
    print(f" Starting HELIX Pronunciation Service on http://{HOST}:{PORT}")
    print(f" Swagger UI: http://localhost:{PORT}/docs")
    print(f"=======================================================\n")
    uvicorn.run("app.main:app", host=HOST, port=PORT, reload=reload_flag)
