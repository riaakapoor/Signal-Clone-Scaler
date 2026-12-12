from typing import Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictInt,
    StrictStr,
    model_validator,
)


class EventPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EmptyPayload(EventPayload):
    pass


class ConversationPayload(EventPayload):
    conversation_id: StrictStr = Field(min_length=1, max_length=36)


class MessageSendPayload(ConversationPayload):
    body: StrictStr = Field(min_length=1, max_length=10000)
    client_msg_id: StrictStr | None = Field(default=None, max_length=64)
    reply_to_message_id: StrictStr | None = Field(default=None, max_length=36)


class ReceiptDeliveredPayload(EventPayload):
    conversation_id: StrictStr | None = Field(default=None, min_length=1, max_length=36)
    message_ids: list[StrictStr] | None = Field(default=None, max_length=100)


class ReceiptReadPayload(ConversationPayload):
    up_to_seq: StrictInt = Field(ge=0)


class MessageIdPayload(EventPayload):
    message_id: StrictStr = Field(min_length=1, max_length=36)


class ReactionSetPayload(MessageIdPayload):
    emoji: StrictStr = Field(min_length=1, max_length=16)


EVENT_PAYLOAD_TYPES: dict[str, type[EventPayload]] = {
    "ping": EmptyPayload,
    "message.send": MessageSendPayload,
    "typing.start": ConversationPayload,
    "typing.stop": ConversationPayload,
    "receipt.delivered": ReceiptDeliveredPayload,
    "receipt.read": ReceiptReadPayload,
    "reaction.set": ReactionSetPayload,
    "reaction.remove": MessageIdPayload,
}


class WSIncomingEvent(BaseModel):
    type: Literal[
        "ping",
        "message.send",
        "typing.start",
        "typing.stop",
        "receipt.delivered",
        "receipt.read",
        "reaction.set",
        "reaction.remove",
    ]
    payload: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_event_payload(self) -> "WSIncomingEvent":
        payload_model = EVENT_PAYLOAD_TYPES[self.type]
        self.payload = payload_model.model_validate(self.payload).model_dump(
            exclude_none=True
        )
        return self
