"""
小红书爬虫 Flask 微服务
优先使用 Playwright 模拟浏览器，API 方式作为备用
"""
import os
from flask import Flask, request, jsonify
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
COOKIE = os.getenv("XHS_COOKIE", "")
PORT = int(os.getenv("PORT", 5001))


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "cookie_configured": bool(COOKIE)})


@app.route("/search", methods=["GET"])
def search():
    keyword = request.args.get("keyword", "")
    page_size = int(request.args.get("page_size", 20))

    if not keyword:
        return jsonify({"error": "keyword 不能为空"}), 400

    try:
        from xhs_playwright import search_notes_sync
        notes = search_notes_sync(keyword, page_size)
        return jsonify({"success": True, "data": notes, "total": len(notes), "method": "playwright"})
    except Exception as e:
        return jsonify({"error": f"采集失败: {str(e)}"}), 500


@app.route("/note/<note_id>", methods=["GET"])
def get_note(note_id: str):
    return jsonify({"error": "暂不支持单笔记详情"}), 501


if __name__ == "__main__":
    print(f"小红书爬虫服务启动，端口: {PORT}")
    print(f"Cookie 状态: {'已配置' if COOKIE else '未配置'}")
    app.run(host="0.0.0.0", port=PORT, debug=False)
