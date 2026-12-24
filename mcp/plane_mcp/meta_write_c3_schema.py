"""Closed C3 resource references; bytes and provider URLs never enter MCP inputs."""
from typing import Annotated, Literal
import re

from pydantic import AfterValidator, Field

from plane_mcp.meta_write_c2_schema import CallToAction, Closed, DecimalId, Link, Name, Text
from plane_mcp.tools._common import Id


class ResourceRef(Closed):
    file_asset_id: Id


class ImageUpload(Closed):
    resources: Annotated[list[ResourceRef], Field(min_length=1, max_length=8, json_schema_extra={"uniqueItems": True})]
    repeat_of: Id | None = None


class VideoUpload(Closed):
    resource: ResourceRef
    name: Name
    repeat_of: Id | None = None


class BoostPost(Closed):
    post_id: Annotated[str, Field(pattern=r"^[0-9]{1,64}_[0-9]{1,64}$")]
    name: Name
    status: Literal["PAUSED"] = "PAUSED"
    repeat_of: Id | None = None


def plain_message(value):
    if re.search(r"<[^>]+>", value):
        raise ValueError("welcome_message must be plain text")
    return value


class WelcomeMessage(Closed):
    welcome_message: Annotated[str, Field(min_length=1, max_length=2000), AfterValidator(plain_message)]


class DeliveryResource(Closed):
    file_asset_id: Annotated[str, Field(min_length=36, max_length=36)]


class DeliveryFormat(Closed):
    width: int
    height: int


class DeliveryAd(Closed):
    resource: DeliveryResource
    name: Name
    adset_id: DecimalId
    page_id: DecimalId
    message: Text
    headline: Name
    link: Link
    call_to_action_type: CallToAction
    format_spec: DeliveryFormat


MODELS = {"create_ad_image": ImageUpload, "create_ad_video": VideoUpload, "boost_post": BoostPost,
    "set_page_welcome_message": WelcomeMessage, "create_ad_from_delivery": DeliveryAd}
TARGET_KINDS = {"create_ad_image": "account", "create_ad_video": "account", "boost_post": "adset", "set_page_welcome_message": "ad"}
# DeliveryAd is exported for the native web writer, not admitted as a generic MCP action.
C3Parameters = ImageUpload | VideoUpload | BoostPost | WelcomeMessage


if __name__ == "__main__":
    import argparse
    import json

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", action="store_true", required=True)
    parser.parse_args()
    print(json.dumps({action: model.model_json_schema() for action, model in MODELS.items()}, indent=2))
