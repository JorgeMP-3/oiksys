"""Closed C2 inputs. The exported JSON Schema is the backend's data contract."""
from typing import Annotated, Literal
from datetime import datetime, timedelta
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator, create_model

from plane_mcp.tools._common import Id

Money = Annotated[int, Field(strict=True, gt=0, le=2**63 - 1)]
Name = Annotated[str, Field(min_length=1, max_length=255)]
BidStrategy = Literal["LOWEST_COST_WITHOUT_CAP", "LOWEST_COST_WITH_BID_CAP", "COST_CAP"]
Objective = Literal["OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_ENGAGEMENT", "OUTCOME_SALES",
                    "OUTCOME_AWARENESS", "OUTCOME_APP_PROMOTION"]
Category = Literal["NONE", "HOUSING", "EMPLOYMENT", "CREDIT", "FINANCIAL_PRODUCTS_SERVICES", "ISSUES_ELECTIONS_POLITICS"]
DecimalId = Annotated[str, Field(pattern=r"^[0-9]{1,64}$")]
Text = Annotated[str, Field(max_length=4096)]
Goal = Literal["LEAD_GENERATION", "LINK_CLICKS", "IMPRESSIONS", "REACH", "CONVERSATIONS", "OFFSITE_CONVERSIONS"]
Destination = Literal["WEBSITE", "MESSENGER", "INSTAGRAM_DIRECT"]


def https_link(value):
    parsed = urlsplit(value)
    parsed.port
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None or parsed.password is not None
            or any(ord(character) < 33 for character in value)):
        raise ValueError("an HTTPS link without credentials is required")
    return value


def dated(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError("a timezone is required")
    return value


Date = Annotated[str, Field(min_length=1, max_length=64), AfterValidator(dated)]


class Closed(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    @model_validator(mode="before")
    @classmethod
    def no_explicit_null(cls, value):
        if isinstance(value, dict) and any(item is None for item in value.values()):
            raise ValueError("omit optional fields instead of sending null")
        if isinstance(value, dict) and "start_time" in value and "end_time" in value:
            if not all(isinstance(value[key], str) for key in ("start_time", "end_time")):
                raise ValueError("dates must be ISO strings with timezone")
            for key in ("start_time", "end_time"):
                dated(value[key])
            start, end = (datetime.fromisoformat(value[key].replace("Z", "+00:00")) for key in ("start_time", "end_time"))
            if not start < end < start + timedelta(days=365):
                raise ValueError("end_time must follow start_time by less than a year")
        return value


class Geography(Closed):
    countries: Annotated[list[Annotated[str, Field(pattern=r"^[A-Z]{2}$")]], Field(min_length=1, max_length=50)]


class Interest(Closed):
    id: DecimalId


class Targeting(Closed):
    geo_locations: Geography
    age_min: Annotated[int, Field(ge=18, le=65)] | None = None
    age_max: Annotated[int, Field(ge=18, le=65)] | None = None
    genders: Annotated[list[Annotated[int, Field(strict=True, ge=1, le=2)]], Field(min_length=1, max_length=2)] | None = None
    interests: Annotated[list[Interest], Field(min_length=1, max_length=50)] | None = None
    publisher_platforms: Annotated[list[Literal["facebook", "instagram"]], Field(min_length=1, max_length=2, json_schema_extra={"uniqueItems": True})] | None = None
    facebook_positions: Annotated[list[Literal["feed", "story"]], Field(min_length=1, max_length=2, json_schema_extra={"uniqueItems": True})] | None = None
    instagram_positions: Annotated[list[Literal["stream", "story"]], Field(min_length=1, max_length=2, json_schema_extra={"uniqueItems": True})] | None = None

    @model_validator(mode="after")
    def ages_and_sets(self):
        if self.age_min is not None and self.age_max is not None and self.age_min > self.age_max:
            raise ValueError("age range is inverted")
        for items in (self.geo_locations.countries, self.genders, [v.id for v in self.interests] if self.interests else None,
                self.publisher_platforms, self.facebook_positions, self.instagram_positions):
            if items is not None and len(set(items)) != len(items):
                raise ValueError("duplicate targeting value")
        return self


class PagePromotion(Closed):
    page_id: DecimalId


class PixelPromotion(Closed):
    pixel_id: DecimalId
    custom_event_type: Literal["LEAD", "PURCHASE", "COMPLETE_REGISTRATION"]


class RegionalIdentity(Closed):
    type: Literal["FINANCIAL_SERVICES_AUTHORIZATION"]
    identity_id: DecimalId


class Enrollment(Closed):
    enroll_status: Literal["OPT_IN", "OPT_OUT"]


class Features(Closed):
    standard_enhancements: Enrollment


class Degrees(Closed):
    creative_features_spec: Features


CallToAction = Literal["LEARN_MORE", "SIGN_UP", "CONTACT_US", "SHOP_NOW", "GET_QUOTE"]
ImageHash = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,128}$")]
Link = Annotated[str, Field(min_length=1, max_length=2048), AfterValidator(https_link)]


class Card(Closed):
    link: Link
    headline: Name
    description: Text | None = None
    image_hash: ImageHash


class CreativeCommon(Closed):
    page_id: DecimalId
    message: Text
    call_to_action_type: CallToAction = "LEARN_MORE"
    url_tags: Annotated[str, Field(max_length=2048)] | None = None
    degrees_of_freedom_spec: Degrees | None = None


class LinkCreative(CreativeCommon):
    kind: Literal["link"]
    link: Link
    headline: Name
    description: Text | None = None
    image_hash: ImageHash


class CarouselCreative(CreativeCommon):
    kind: Literal["carousel"]
    cards: Annotated[list[Card], Field(min_length=2, max_length=10)]


Creative = Annotated[LinkCreative | CarouselCreative, Field(discriminator="kind")]


class AdCreate(Closed):
    name: Name
    creative_id: DecimalId | None = None
    creative: Creative | None = None
    status: Literal["PAUSED"] = "PAUSED"

    @model_validator(mode="after")
    def one_creative(self):
        if (self.creative_id is None) == (self.creative is None):
            raise ValueError("choose an existing creative or a new closed spec")
        return self


class AdsetCreate(Closed):
    name: Name
    optimization_goal: Goal
    billing_event: Literal["IMPRESSIONS", "LINK_CLICKS"]
    targeting: Targeting
    daily_budget: Money | None = None
    bid_strategy: BidStrategy = "LOWEST_COST_WITHOUT_CAP"
    bid_amount: Money | None = None
    destination_type: Destination | None = None
    promoted_object: PagePromotion | PixelPromotion | None = None
    start_time: Date | None = None
    end_time: Date | None = None
    dsa_beneficiary: Name | None = None
    dsa_payor: Name | None = None
    regional_regulated_categories: Annotated[list[Literal["FINANCIAL_PRODUCTS_SERVICES"]], Field(max_length=1)] | None = None
    regional_regulation_identities: Annotated[list[RegionalIdentity], Field(max_length=10)] | None = None
    status: Literal["PAUSED"] = "PAUSED"
    ads: Annotated[list[AdCreate], Field(max_length=3)] = []

    @model_validator(mode="after")
    def capped_bid(self):
        if self.bid_strategy != "LOWEST_COST_WITHOUT_CAP" and self.bid_amount is None:
            raise ValueError("capped bidding requires bid_amount")
        return self


class CampaignCreate(Closed):
    name: Name
    objective: Objective
    special_ad_categories: Annotated[list[Category], Field(max_length=6)] = ["NONE"]
    daily_budget: Money | None = None
    bid_strategy: BidStrategy = "LOWEST_COST_WITHOUT_CAP"
    is_adset_budget_sharing_enabled: bool = False
    status: Literal["PAUSED"] = "PAUSED"
    repeat_of: Id | None = None
    adsets: Annotated[list[AdsetCreate], Field(max_length=1)] = []


class AdsetRoot(AdsetCreate):
    repeat_of: Id | None = None


class AdRoot(AdCreate):
    repeat_of: Id | None = None


class Duplicate(Closed):
    campaign_id: DecimalId | None = None
    deep_copy: bool = False
    status_option: Literal["PAUSED"] = "PAUSED"
    repeat_of: Id | None = None


class Update(Closed):
    @model_validator(mode="after")
    def changes_required(self):
        if not self.model_fields_set:
            raise ValueError("at least one change is required")
        return self


class CampaignUpdate(Update):
    name: Name | None = None
    bid_strategy: BidStrategy | None = None
    spend_cap: Money | None = None
    special_ad_categories: Annotated[list[Category], Field(min_length=1, max_length=6)] | None = None


AdsetUpdate = create_model("AdsetUpdate", __base__=Update, **{
    key: (field.rebuild_annotation() | None, None) for key, field in AdsetCreate.model_fields.items()
    if key not in {"daily_budget", "status", "ads", "billing_event", "promoted_object"}})


class ExistingCreative(Closed):
    creative_id: DecimalId


class AdUpdate(Update):
    name: Name | None = None
    creative: ExistingCreative | None = None
    conversion_domain: Annotated[str, Field(pattern=r"^[A-Za-z0-9.-]{1,253}$")] | None = None
    display_sequence: Annotated[int, Field(ge=0, le=2**31 - 1)] | None = None


class CreativeUpdate(Update):
    message: Text | None = None
    headline: Name | None = None
    description: Text | None = None
    link: Link | None = None
    image_hash: ImageHash | None = None
    call_to_action_type: CallToAction | None = None
    card_index: Annotated[int, Field(ge=0, le=9)] | None = None
    url_tags: Annotated[str, Field(max_length=2048)] | None = None
    degrees_of_freedom_spec: Degrees | None = None


MODELS = {"create_campaign": CampaignCreate, "create_adset": AdsetRoot, "create_ad": AdRoot,
    "duplicate_adset": Duplicate, "update_campaign": CampaignUpdate, "update_adset": AdsetUpdate,
    "update_ad": AdUpdate, "update_ad_creative": CreativeUpdate}
C2Parameters = CampaignCreate | AdsetRoot | AdRoot | Duplicate | CampaignUpdate | AdsetUpdate | AdUpdate | CreativeUpdate


if __name__ == "__main__":
    import argparse
    import json

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", action="store_true", required=True,
                        help="write the backend JSON Schema export to stdout")
    parser.parse_args()
    print(json.dumps({action: model.model_json_schema() for action, model in MODELS.items()}, indent=2))
