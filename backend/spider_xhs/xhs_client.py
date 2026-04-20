"""
小红书数据采集客户端
基于小红书 Web 端接口，需要提供有效的 Cookie
"""
import re
import time
import random
import hashlib
import requests
from typing import Optional


class XHSClient:
    BASE_URL = "https://www.xiaohongshu.com"
    API_URL = "https://edith.xiaohongshu.com"

    def __init__(self, cookie: str):
        self.cookie = cookie
        self.session = requests.Session()
        self.session.headers.update({
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Cookie": cookie,
            "Referer": "https://www.xiaohongshu.com/",
            "Origin": "https://www.xiaohongshu.com",
            "Content-Type": "application/json",
        })

    def _sleep(self):
        """随机延迟，避免频率过高"""
        time.sleep(random.uniform(1.5, 3.0))

    def search_notes(self, keyword: str, page: int = 1, page_size: int = 20) -> list:
        """搜索笔记"""
        self._sleep()
        url = f"{self.API_URL}/api/sns/web/v1/search/notes"
        payload = {
            "keyword": keyword,
            "page": page,
            "page_size": page_size,
            "search_id": hashlib.md5(f"{keyword}{time.time()}".encode()).hexdigest(),
            "sort": "general",
            "note_type": 0,
        }
        try:
            resp = self.session.post(url, json=payload, timeout=15)
            data = resp.json()
            print(f"[DEBUG] search status={resp.status_code}, success={data.get('success')}, msg={data.get('msg','')}, items={len(data.get('data',{}).get('items',[]))}")
            if data.get("success"):
                items = data.get("data", {}).get("items", [])
                return [self._parse_note_item(item) for item in items if item.get("model_type") == "note"]
            # 尝试备用接口
            return self._search_v2(keyword, page_size)
        except Exception as e:
            print(f"搜索失败: {e}")
        return []

    def _search_v2(self, keyword: str, page_size: int = 20) -> list:
        """备用搜索接口"""
        url = f"{self.BASE_URL}/api/sns/web/v1/search/notes"
        params = {"keyword": keyword, "page": 1, "page_size": page_size, "sort": "general"}
        try:
            resp = self.session.get(url, params=params, timeout=15)
            data = resp.json()
            print(f"[DEBUG] search_v2 status={resp.status_code}, keys={list(data.keys())}")
            if data.get("success"):
                items = data.get("data", {}).get("items", [])
                return [self._parse_note_item(item) for item in items if item.get("model_type") == "note"]
        except Exception as e:
            print(f"备用搜索失败: {e}")
        return []

    def get_note_detail(self, note_id: str) -> Optional[dict]:
        """获取笔记详情"""
        self._sleep()
        url = f"{self.API_URL}/api/sns/web/v1/feed"
        payload = {
            "source_note_id": note_id,
            "image_formats": ["jpg", "webp", "avif"],
        }
        try:
            resp = self.session.post(url, json=payload, timeout=15)
            data = resp.json()
            if data.get("success"):
                items = data.get("data", {}).get("items", [])
                if items:
                    return self._parse_note_detail(items[0].get("note_card", {}))
        except Exception as e:
            print(f"获取笔记详情失败: {e}")
        return None

    def _parse_note_item(self, item: dict) -> dict:
        note = item.get("note_card", {})
        return {
            "id": note.get("note_id", ""),
            "title": note.get("display_title", ""),
            "desc": note.get("desc", ""),
            "likes": note.get("interact_info", {}).get("liked_count", "0"),
            "comments": note.get("interact_info", {}).get("comment_count", "0"),
            "author": note.get("user", {}).get("nickname", ""),
            "cover": note.get("cover", {}).get("url_default", ""),
            "url": f"https://www.xiaohongshu.com/explore/{note.get('note_id', '')}",
        }

    def _parse_note_detail(self, note: dict) -> dict:
        return {
            "id": note.get("note_id", ""),
            "title": note.get("title", ""),
            "desc": note.get("desc", ""),
            "likes": note.get("interact_info", {}).get("liked_count", "0"),
            "comments": note.get("interact_info", {}).get("comment_count", "0"),
            "author": note.get("user", {}).get("nickname", ""),
            "images": [img.get("url_default", "") for img in note.get("image_list", [])],
            "url": f"https://www.xiaohongshu.com/explore/{note.get('note_id', '')}",
            "tags": [tag.get("name", "") for tag in note.get("tag_list", [])],
        }
