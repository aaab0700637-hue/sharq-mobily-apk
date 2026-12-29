from pathlib import Path
import json
from pyramid.config import Configurator
from pyramid.response import FileResponse, Response

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


def index_view(request):
    idx = STATIC_DIR / "index.html"
    if idx.exists():
        return FileResponse(str(idx), request=request, content_type="text/html")
    return Response("ORANOA Pyramid server is running", content_type="text/plain")


def manifest_view(request):
    mf = STATIC_DIR / "manifest.json"
    if mf.exists():
        return FileResponse(str(mf), request=request, content_type="application/manifest+json")
    data = {
        "name": "ORANOA AI // CYBER COMPANION",
        "short_name": "ORANOA",
        "start_url": "/",
        "scope": "/",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#090b0f",
        "theme_color": "#5e1620",
        "icons": [
            {
                "src": "/assets/logo.jpg",
                "sizes": "512x512",
                "type": "image/jpeg",
                "purpose": "any",
            }
        ],
    }
    return Response(json.dumps(data, ensure_ascii=False), content_type="application/manifest+json", charset="utf-8")


def status_view(request):
    return {
        "status": "OK",
        "service": "ORANOA",
        "framework": "pyramid",
        "voice_default": "ar-SA-HamedNeural",
    }





def _load_legacy_module():
    import importlib.util, sys
    api_file = Path.home() / "MY_AI_PROJECT/api_server.py"
    if not api_file.exists():
        return None
    mod_name = "oranoa_legacy_api_server"
    mod = sys.modules.get(mod_name)
    if mod is None:
        spec = importlib.util.spec_from_file_location(mod_name, str(api_file))
        if not spec or not spec.loader:
            return None
        mod = importlib.util.module_from_spec(spec)
        sys.modules[mod_name] = mod
        spec.loader.exec_module(mod)
    return mod

def _legacy_bridge_reply(message: str, payload: dict):
    try:
        mod = _load_legacy_module()
        if mod is None:
            return None
        router = getattr(mod, "router", None)
        if router is not None and hasattr(router, "ask"):
            res = router.ask(message)
            if isinstance(res, dict):
                reply = res.get("reply") or res.get("response") or res.get("text")
                if reply:
                    return {"reply": str(reply), "bridged_from": "router.ask"}
            elif res is not None:
                return {"reply": str(res), "bridged_from": "router.ask"}
        for fn_name in ("generate_reply", "ask_oranoa", "chat_reply", "handle_chat", "process_message"):
            fn = getattr(mod, fn_name, None)
            if callable(fn):
                res = fn(message) if fn.__code__.co_argcount == 1 else fn(message, payload)
                if isinstance(res, dict) and res.get("reply"):
                    return {"reply": str(res["reply"]), "bridged_from": fn_name}
                if res is not None:
                    return {"reply": str(res), "bridged_from": fn_name}
    except Exception as exc:
        return {"bridge_error": str(exc)}
    return None


def chat_view(request):
    try:
        payload = request.json_body if request.body else {}
    except Exception:
        payload = {}
    message = str(payload.get("message", "")).strip()
    bridged = _legacy_bridge_reply(message, payload) if message else None
    if isinstance(bridged, dict) and bridged.get("reply"):
        return {
            "status": "OK",
            "engine": "pyramid+legacy",
            "voice": str(payload.get("voice") or "ar-SA-HamedNeural"),
            "reply": bridged["reply"],
            "source": bridged.get("bridged_from", "api_server.py"),
        }
    return {
        "status": "OK",
        "engine": "pyramid",
        "voice": "ar-SA-HamedNeural",
        "reply": f"pyramid:{message}" if message else "oranoa:pyramid",
        "bridge_note": bridged.get("bridge_error") if isinstance(bridged, dict) else None,
    }


def voices_view(request):
    import json
    cat_path = Path.home() / "MY_AI_PROJECT/voices_catalog.json"
    if cat_path.exists():
        return json.loads(cat_path.read_text(encoding="utf-8"))
    return {"status": "OK", "default": "ar-SA-HamedNeural", "voices": ["ar-SA-HamedNeural"]}

def tts_view(request):
    import asyncio, os, shutil, subprocess
    from pyramid.response import Response
    try:
        payload = request.json_body if request.body else {}
    except Exception:
        payload = {}
    text = str(payload.get("text", "")).strip()
    if not text:
        return {"status": "ERR", "error": "empty text"}
    voice = str(payload.get("voice") or os.environ.get("EDGE_TTS_VOICE") or "ar-SA-HamedNeural").strip()
    try:
        import edge_tts
        async def _synth():
            chunks = []
            comm = edge_tts.Communicate(text[:500], voice)
            async for chunk in comm.stream():
                if chunk.get("type") == "audio":
                    chunks.append(chunk["data"])
            return b"".join(chunks)
        audio = asyncio.run(_synth())
        if audio:
            return Response(audio, content_type="audio/mpeg")
    except Exception as exc:
        edge_err = str(exc)
    else:
        edge_err = "empty audio"
    tts_bin = shutil.which("termux-tts-speak")
    if tts_bin:
        subprocess.Popen([tts_bin, text[:500]])
        return {"status": "OK", "engine": "termux-tts-speak", "voice": voice}
    return {"status": "OK", "engine": "pyramid-noop", "voice": voice, "edge_error": edge_err}


def main(global_config, **settings):
    config = Configurator(settings=settings)
    config.add_route("index", "/")
    config.add_view(index_view, route_name="index")

    config.add_route("manifest", "/manifest.json")
    config.add_view(manifest_view, route_name="manifest")

    config.add_route("api_status", "/api/status")
    config.add_view(status_view, route_name="api_status", renderer="json")

    config.add_route("api_chat", "/api/chat")
    config.add_view(chat_view, route_name="api_chat", renderer="json", request_method="POST")

    config.add_route("api_voices", "/api/voices")
    config.add_view(voices_view, route_name="api_voices", renderer="json", request_method="GET")

    config.add_route("api_tts", "/api/tts")
    config.add_view(tts_view, route_name="api_tts", renderer="json", request_method="POST")

    config.add_static_view(name="assets", path=str(STATIC_DIR / "assets"))
    config.add_static_view(name="static", path=str(STATIC_DIR))
    return config.make_wsgi_app()
