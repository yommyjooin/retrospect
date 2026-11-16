# tink-py 1.16에는 py.typed가 없어 mypy strict용 최소 스텁을 둔다 (이 레포가 쓰는 공개 API만).
# 실제 시그니처는 site-packages/tink 소스의 타입 주석을 옮긴 것이다. 없는 이름은 Any.
from typing import Any, TypeVar

from tink import aead as aead
from tink import json_proto_keyset_format as json_proto_keyset_format
from tink import mac as mac
from tink import proto_keyset_format as proto_keyset_format
from tink import secret_key_access as secret_key_access
from tink.proto import tink_pb2

_P = TypeVar("_P")

class TinkError(Exception): ...
class KeyAccess: ...

class KeysetHandle:
    def keyset_info(self) -> tink_pb2.KeysetInfo: ...
    def primitive(self, primitive_class: type[_P]) -> _P: ...

def new_keyset_handle(key_template: Any) -> KeysetHandle: ...
def __getattr__(name: str) -> Any: ...
