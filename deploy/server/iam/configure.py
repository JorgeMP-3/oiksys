"""Apply a small, closed set of Authentik flows on the dedicated instance."""
import json
import os
import time
from pathlib import Path

from django.db import transaction
from authentik.brands.models import Brand
from authentik.core.models import Application, User
from authentik.crypto.models import CertificateKeyPair
from authentik.flows.models import Flow, FlowStageBinding
from authentik.policies.expression.models import ExpressionPolicy
from authentik.policies.models import PolicyBinding
from authentik.policies.password.models import PasswordPolicy
from authentik.providers.oauth2.models import OAuth2Provider, RedirectURI, RedirectURIMatchingMode, ScopeMapping
from authentik.stages.authenticator_totp.models import AuthenticatorTOTPStage
from authentik.stages.authenticator_validate.models import AuthenticatorValidateStage
from authentik.stages.deny.models import DenyStage
from authentik.stages.identification.models import IdentificationStage
from authentik.stages.password.models import PasswordStage
from authentik.stages.prompt.models import Prompt, PromptStage
from authentik.stages.redirect.models import RedirectStage
from authentik.stages.user_login.models import UserLoginStage
from authentik.stages.user_logout.models import UserLogoutStage
from authentik.stages.user_write.models import UserWriteStage

TEXT = json.loads(Path("/app/es.json").read_text())
COMPANY = json.loads(Path("/site.json").read_text())["installation"]["name"]
PORTAL = "https://" + os.environ["PORTAL"]
CLIENT = "oiksys-app"
SCOPES = ["goauthentik.io/providers/oauth2/scope-" + s for s in ("openid", "email", "profile")]
# Reserve the empty identifier (never a login name) for a per-source counter.
# Authentik's ordinary reputation combines successes and failures, caps scores
# per user and does not refresh expired rows on conflict. Count each password
# submission once, before authentication, including retries in an open plan.
ATTEMPTS = 10
WINDOW = 60
LIMIT_EVENT = "company_login_limit"
ALLOW_LOGIN = f"""
from datetime import timedelta
from django.db import transaction
from django.utils.timezone import now
from authentik.events.models import Event
from authentik.policies.reputation.models import Reputation
if request.http_request.method != "POST":
    return True
with transaction.atomic():
    counters = Reputation.objects.including_expired().select_for_update()
    counter, created = counters.get_or_create(ip=str(ak_client_ip), identifier="")
    instant = now()
    if created or counter.expires <= instant:
        counter.score = 0
        counter.expires = instant + timedelta(seconds={WINDOW})
    counter.score += 1
    counter.save(update_fields=["score", "expires", "updated"])
    if counter.score == {ATTEMPTS} + 1:
        Event.new("{LIMIT_EVENT}", app="oiksys").save()
    return counter.score <= {ATTEMPTS}
"""
# A failed stage policy skips that stage. Only a password authenticated by the
# configured backend may therefore advance to the factor and session stages.
DENY_UNVERIFIED = """
user = request.context.get("pending_user")
return getattr(user, "backend", None) != "authentik.core.auth.InbuiltBackend"
"""
# The portal can legitimately ask an authenticated user to sign in again.
# Only a login opened directly lacks the provider's application context.
DIRECT_LOGIN = """
return request.http_request.user.is_authenticated and not request.context.get("application")
"""
# A consumed link can still have an open browser plan. Recheck it on every stage and submission.
VALID_GRANT = """
from django.utils.timezone import now
user = request.context.get("pending_user")
current = ak_user_by(pk=user.pk) if user else None
if not current or not current.is_active:
    return False
grant = current.attributes.get("grant", {})
if current.last_login and current.last_login.timestamp() > grant.get("recovery", 0):
    return False
return (grant.get("expires", 0) > now().timestamp()
        and grant.get("nonce") == request.context.get("grant")
        and bool(request.context.get("grant")))
"""
VALID = """
if request.http_request.user.is_authenticated:
    return False
""" + VALID_GRANT


def stage(model, name, **values):
    return model.objects.update_or_create(name="company-" + name, defaults=values)[0]


def flow(name, title, kind, stages, guard=None):
    slug = "company-" + name
    obj, _ = Flow.objects.update_or_create(slug=slug, defaults=dict(
        name=slug, title=title, designation=kind, background="",
        authentication="require_authenticated" if kind == "authorization" else "none"))
    bindings = FlowStageBinding.objects.filter(target=obj)
    if not guard:
        bindings.delete()
        for order, item in enumerate(stages, 1):
            FlowStageBinding.objects.create(target=obj, stage=item, order=order * 10)
        return obj
    # The activation plan stored with a mailed link references these bindings
    # by ID. A restart during first installation must keep those references.
    # A valid invitation starts with a clean SSO session. Leave the old
    # binding IDs intact for links issued before the update.
    logout = stage(UserLogoutStage, "leave")
    leave, _ = FlowStageBinding.objects.update_or_create(target=obj, stage=logout, order=5)
    stage_policy(obj, logout, VALID_GRANT, False)
    keep = [leave.pk]
    deny = stage(DenyStage, "expired", deny_message=TEXT["expired"])
    for order, item in enumerate(stages, 1):
        for step, negate in [(deny, True), (item, False)]:
            binding, _ = FlowStageBinding.objects.update_or_create(
                target=obj, stage=step, order=order * 10 - int(negate),
                defaults=dict(evaluate_on_plan=False, re_evaluate_policies=True, policy_engine_mode="all"))
            policy, _ = PolicyBinding.objects.update_or_create(target=binding, policy=guard, order=0,
                                                               defaults=dict(negate=negate, failure_result=False))
            PolicyBinding.objects.filter(target=binding).exclude(pk=policy.pk).delete()
            keep.append(binding.pk)
    bindings.exclude(pk__in=keep).delete()
    return obj


def stage_policy(target, step, expression, failure):
    rule, _ = ExpressionPolicy.objects.update_or_create(name=step.name, defaults=dict(expression=expression))
    binding = FlowStageBinding.objects.get(target=target, stage=step)
    binding.evaluate_on_plan = False
    binding.re_evaluate_policies = True
    binding.save()
    PolicyBinding.objects.update_or_create(target=binding, policy=rule, order=0, defaults=dict(failure_result=failure))


@transaction.atomic
def apply():
    # A company owner is never an Authentik administrator.
    User.objects.filter(username="akadmin").update(is_active=False)
    password = stage(PasswordStage, "password", backends=["authentik.core.auth.InbuiltBackend"])
    # With a combined form, hiding the match would pre-fill pending_user_identifier
    # only for an unknown address, making two otherwise identical errors differ.
    identify = stage(IdentificationStage, "identify", user_fields=["email"], password_stage=password,
                     case_insensitive_matching=True, pretend_user_exists=True, show_matched_user=True,
                     enrollment_flow=None, recovery_flow=None, passwordless_flow=None)
    verify = stage(AuthenticatorValidateStage, "verify", device_classes=["totp"],
                   not_configured_action="deny", last_auth_threshold="seconds=0")
    session = stage(UserLoginStage, "session", remember_device="seconds=0", session_duration="hours=8")
    pause = stage(DenyStage, "pause", deny_message=TEXT["pause"])
    signed_in = stage(DenyStage, "signed-in", deny_message=TEXT["alreadySignedIn"])
    login = flow("login", TEXT["signIn"].format(company=COMPANY), "authentication",
                 [signed_in, identify, pause, verify, session])
    stage_policy(login, signed_in, DIRECT_LOGIN, True)
    stage_policy(login, identify, ALLOW_LOGIN, False)
    stage_policy(login, pause, DENY_UNVERIFIED, True)
    title = TEXT["activate"].format(company=COMPANY)
    # A mail preview should not consume the one-time token.
    start = stage(PromptStage, "start")
    start.fields.set([Prompt.objects.update_or_create(name="company-info", defaults=dict(
        field_key="info", label="", type="static", required=False, order=0, initial_value=TEXT["start"]))[0]])
    flow("start", title, "stage_configuration", [start])
    prompt = stage(PromptStage, "choose")
    fields = []
    for order, (key, label) in enumerate([("password", "password"), ("password_repeat", "repeat")]):
        field, _ = Prompt.objects.update_or_create(name="company-" + key, defaults=dict(
            field_key=key, label=TEXT[label], type="password", required=True, order=order))
        fields.append(field)
    prompt.fields.set(fields)
    policy, _ = PasswordPolicy.objects.update_or_create(name="company-length", defaults=dict(
        length_min=12, error_message=TEXT["tooShort"]))
    prompt.validation_policies.set([policy])
    totp = stage(AuthenticatorTOTPStage, "totp", digits=6)
    save = stage(UserWriteStage, "save", user_creation_mode="never_create")
    # Require a fresh password + TOTP login. Setup alone never creates an SSO session.
    done = stage(RedirectStage, "done", mode="static", target_static=PORTAL + "/auth/oidc/login", keep_context=False)
    guard, _ = ExpressionPolicy.objects.update_or_create(name="company-grant", defaults=dict(expression=VALID))
    activate = flow("activate", title, "recovery", [prompt, totp, save, done], guard)
    authorize = flow("authorize", COMPANY, "authorization", [])
    brand = Brand.objects.select_for_update().get(default=True)
    brand.flow_authentication = login
    brand.flow_recovery = activate
    brand.branding_title = COMPANY
    brand.branding_logo = brand.branding_favicon = "/static/brand/logo.svg"
    brand.branding_default_flow_background = ""
    brand.branding_custom_css = Path("/app/theme.css").read_text()
    brand.attributes = {"settings": {"locale": "es", "theme": "light"}}
    brand.save()
    provider, _ = OAuth2Provider.objects.update_or_create(name=CLIENT, defaults=dict(
        client_id=CLIENT, client_secret=Path("/run/secrets/oidc").read_text(), client_type="confidential",
        grant_types=["authorization_code"], authentication_flow=login, authorization_flow=authorize,
        signing_key=CertificateKeyPair.objects.get(name="authentik Self-signed Certificate"),
        issuer_mode="per_provider", sub_mode="user_uuid", include_claims_in_id_token=True,
        access_code_validity="minutes=1", access_token_validity="minutes=5",
        redirect_uris=[RedirectURI(RedirectURIMatchingMode.STRICT, PORTAL + "/auth/oidc/callback")]))
    provider.property_mappings.set(ScopeMapping.objects.filter(managed__in=SCOPES))
    Application.objects.update_or_create(slug=CLIENT, defaults=dict(name=COMPANY, provider=provider))


def configure():
    # The worker applies blueprints asynchronously after the server becomes healthy.
    for _ in range(75):
        if (Brand.objects.filter(default=True).exists() and User.objects.filter(username="akadmin").exists()
                and CertificateKeyPair.objects.filter(name="authentik Self-signed Certificate").exists()
                and ScopeMapping.objects.filter(managed__in=SCOPES).count() == len(SCOPES)):
            apply()
            return
        time.sleep(2)
    raise RuntimeError("Authentik blueprints incomplete")
