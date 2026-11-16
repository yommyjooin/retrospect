# protobuf 생성 모듈. 키셋 정보의 primary 키 id만 타입을 주고 나머지는 Any.
from typing import Any

class KeysetInfo:
    primary_key_id: int

def __getattr__(name: str) -> Any: ...
