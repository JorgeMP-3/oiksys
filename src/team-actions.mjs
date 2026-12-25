import { randomUUID } from 'node:crypto';
import { peticion } from '../public/herramientas/rele.js';
import { mayUse } from './herramientas.mjs';

const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const plainText = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RETRY_START = 250, RETRY_MAX = 1_800_000;

export function validPreview(value, now) {
  const expiry = Date.parse(value?.expira);
  return value?.schema_version === 'oiksys.vista-previa.v1' && plainText(value.resumen, 300)
    && Array.isArray(value.detalles) && value.detalles.length <= 20
    && value.detalles.every(d => object(d) && plainText(d.etiqueta, 60) && typeof d.valor === 'string'
      && d.valor.length <= 500 && !/[\u0000-\u001f\u007f]/.test(d.valor))
    && typeof value.confirm_token === 'string' && value.confirm_token.length > 0 && value.confirm_token.length <= 4096
    && typeof value.expira === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value.expira)
    && Number.isFinite(expiry) && expiry > now && expiry <= now + 300_000 && typeof value.deshacer === 'boolean';
}

export function validReceipt(value) {
  return value?.schema_version === 'oiksys.recibo-accion.v1' && plainText(value.recibo, 256)
    && plainText(value.resumen, 300) && typeof value.deshacer === 'boolean';
}

export class TeamActions {
  constructor({ db, registry, granted, catalog, sign, signAttempt, personById, secretStore, fetchImpl, proxyOrigin, enabled = () => true, now = Date.now }) {
    Object.assign(this, { db, registry, granted, catalog, sign, signAttempt, personById, secretStore, fetchImpl, proxyOrigin, enabled, now });
  }

  async context(person, name, toolId, version, capability, capVersion) {
    const active = await this.registry.active(name), tool = active?.manifiesto;
    if (!tool || tool.id !== toolId || tool.version !== version) fail(409, 'caja_desactualizada');
    if (!await mayUse(person, tool, this.granted)) fail(403, 'caja_revocada');
    const declaration = tool.capacidades.find(c => c.id === capability && (!capVersion || c.version === capVersion));
    const cap = declaration && (await this.catalog()).get(`${declaration.id}@${declaration.version}`);
    if (!cap || cap.tipo !== 'accion') fail(409, 'caja_desactualizada');
    return { tool, cap, capVersion: declaration.version };
  }

  async rate(person, toolId) {
    const now = this.now();
    await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('team-action:'||$1||':'||$2))", [person, toolId]);
      await tx.run('DELETE FROM team_action_rate WHERE created_at<=$1', [now - 60_000]);
      const [count] = await tx.query('SELECT count(*)::integer AS count FROM team_action_rate WHERE person_id=$1 AND tool_id=$2', [person, toolId]);
      if (count.count >= 10) fail(429, 'caja_demasiadas');
      await tx.run('INSERT INTO team_action_rate VALUES ($1,$2,$3)', [person, toolId, now]);
    });
  }

  async request(target, token, body, key) {
    let response;
    try {
      response = await this.fetchImpl(new URL(target, this.proxyOrigin), { method: 'POST', redirect: 'manual',
        signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/json', accept: 'application/json',
          'x-oiksys-identity': token, ...(key ? { 'idempotency-key': key } : {}) }, body: JSON.stringify(body) });
    } catch { return { uncertain: true }; }
    if (response.status >= 300 && response.status < 400) return { invalid: true };
    const chunks = []; let size = 0;
    try {
      for await (const chunk of response.body ?? []) {
        size += chunk.length;
        if (size > 65536) return { invalid: true };
        chunks.push(chunk);
      }
    } catch { return { uncertain: true }; }
    let data; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return { invalid: true }; }
    return { status: response.status, data };
  }

  async preview({ person, session, name, input, req, res }) {
    if (!object(input) || Object.keys(input).sort().join(',') !== 'capacidad,cuerpo,herramienta,params,version'
      || !UUID.test(input.herramienta ?? '') || typeof input.version !== 'string' || typeof input.capacidad !== 'string') fail(400, 'invalid_request');
    const { tool, cap, capVersion } = await this.context(person, name, input.herramienta, input.version, input.capacidad);
    const config = { capacidades: { [input.capacidad]: cap } };
    const parsed = peticion(config, { v: 1, id: 'preview', capacidad: input.capacidad, params: input.params }, this.proxyOrigin);
    if (parsed.respuesta) fail(parsed.respuesta.status, parsed.respuesta.code);
    let body; try { body = JSON.stringify({ modo: 'vista_previa', cuerpo: input.cuerpo }); } catch { fail(400, 'invalid_request'); }
    if (!body || Buffer.byteLength(body) > 65536) fail(400, 'invalid_request');
    await this.rate(person.id, tool.id);
    const assertion = await this.sign(req, res, cap.dueno, session, tool.id);
    const result = await this.request(new URL(parsed.url).pathname + new URL(parsed.url).search, assertion, JSON.parse(body));
    if (result.uncertain) fail(503, 'unavailable');
    if ([401, 403, 404].includes(result.status)) fail(403, 'caja_revocada');
    if (result.status >= 500) fail(503, 'unavailable');
    if (result.invalid || result.status !== 200 || !validPreview(result.data, this.now())) fail(502, 'respuesta_invalida');
    if (Buffer.byteLength(JSON.stringify({ modo: 'aplicar', confirm_token: result.data.confirm_token, cuerpo: input.cuerpo })) > 65536)
      fail(400, 'invalid_request');
    const confirmation = randomUUID(), { confirm_token: token, resumen, detalles: details, expira: expiresAt } = result.data;
    const target = new URL(parsed.url).pathname + new URL(parsed.url).search;
    const payload = this.secretStore.encrypt({ token, cuerpo: input.cuerpo, catalogEntry: cap }, confirmation);
    await this.db.run(`INSERT INTO team_action_confirmations
      (id,person_id,session_id,tool_id,tool_name,tool_version,capability,capability_version,owner,target,payload,expires,created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [confirmation, person.id, session.id, tool.id, name, tool.version, input.capacidad, capVersion, cap.dueno, target, payload, Date.parse(expiresAt), this.now()]);
    return { confirmacion: confirmation, resumen, detalles: details.map(({ etiqueta: tag, valor: value }) => ({ etiqueta: tag, valor: value })) };
  }

  async confirm({ person, session, name, input }) {
    if (!object(input) || Object.keys(input).join(',') !== 'confirmacion' || !UUID.test(input.confirmacion ?? '')) fail(400, 'invalid_request');
    const [row] = await this.db.query('SELECT * FROM team_action_confirmations WHERE id=$1', [input.confirmacion]);
    if (!row || row.person_id !== person.id || row.session_id !== session.id || row.tool_name !== name) fail(403, 'caja_revocada');
    if (row.used) fail(409, 'caja_desactualizada');
    if (row.expires <= this.now()) fail(410, 'vista_previa_caducada');
    const current = await this.context(person, name, row.tool_id, row.tool_version, row.capability, row.capability_version);
    if (JSON.stringify(current.cap) !== JSON.stringify(this.secretStore.decrypt(row.payload, row.id).catalogEntry)) fail(409, 'caja_desactualizada');
    const key = randomUUID(), at = this.now();
    await this.db.tx(async tx => {
      if (await tx.run('UPDATE team_action_confirmations SET used=true WHERE id=$1 AND used=false AND expires>$2', [row.id, at]) !== 1)
        fail(409, 'caja_desactualizada');
      await tx.run("INSERT INTO team_action_attempts (confirmation_id,person_id,tool_id,capability,idempotency_key,status,confirmed_at) VALUES ($1,$2,$3,$4,$5,'en_curso',$6)",
        [row.id, row.person_id, row.tool_id, row.capability, key, at]);
    });
    let outcome = await this.recover(row.id);
    if (outcome?.status === 'incierto' && !outcome.blocked_reason) {
      await new Promise(resolve => setTimeout(resolve, RETRY_START));
      outcome = await this.recover(row.id);
    }
    if (outcome?.response_invalid) fail(502, 'respuesta_invalida');
    if (outcome?.status === 'recibido') return JSON.parse(outcome.receipt);
    if (outcome?.status === 'error') fail(outcome.http_status ?? 409, outcome.error_code);
    if (outcome?.status === 'no_aplicada') fail(409, 'no_aplicada');
    fail(503, 'resultado_incierto');
  }

  async recover(id) {
    const now = this.now(), owner = randomUUID();
    const [attempt] = await this.db.query(`UPDATE team_action_attempts SET lease_until=$2,lease_owner=$4 WHERE confirmation_id=$1
      AND status IN ('en_curso','incierto') AND blocked_reason IS NULL AND lease_until<=$3 RETURNING *`, [id, now + 30_000, now, owner]);
    if (!attempt) return null;
    const [row] = await this.db.query('SELECT * FROM team_action_confirmations WHERE id=$1', [id]);
    const active = async () => {
      const [person] = await this.db.query('SELECT status FROM oiksys_users WHERE id=$1', [row.person_id]);
      return person?.status === 'active';
    };
    const blocked = async () => {
      const updated = await this.db.run(`UPDATE team_action_attempts SET status='incierto',blocked_reason='persona_inactiva',
        consult_only=true,lease_until=0,lease_owner=NULL WHERE confirmation_id=$1 AND lease_owner=$2`, [id, owner]);
      return updated ? { status: 'incierto', blocked_reason: 'persona_inactiva' } : null;
    };
    const uncertain = async () => {
      const retries = Number(attempt.retry_count) + 1;
      const delay = retries === 1 ? RETRY_START : Math.min(30_000 * 2 ** Math.min(retries - 2, 6), RETRY_MAX);
      const updated = await this.db.run(`UPDATE team_action_attempts SET status='incierto',retry_count=$2,next_retry_at=$3,
        blocked_reason=NULL,lease_until=0,lease_owner=NULL WHERE confirmation_id=$1 AND lease_owner=$4`, [id, retries, this.now() + delay, owner]);
      return updated ? { status: 'incierto' } : null;
    };
    try {
      if (!await active()) return await blocked();
      let mode = 'consultar';
      const payload = this.secretStore.decrypt(row.payload, row.id);
      if (!attempt.consult_only && this.enabled() && now - attempt.confirmed_at <= 120_000) {
        try {
          const person = await this.personById(row.person_id);
          if (person) {
            const current = await this.context(person, row.tool_name, row.tool_id, row.tool_version, row.capability, row.capability_version);
            if (JSON.stringify(current.cap) === JSON.stringify(payload.catalogEntry)) mode = 'aplicar';
          }
        } catch (error) {
          if (!['caja_revocada', 'caja_desactualizada'].includes(error.code)) throw error;
        }
      }
      if (mode === 'consultar' && !attempt.consult_only) {
        if (!await this.db.run('UPDATE team_action_attempts SET consult_only=true WHERE confirmation_id=$1 AND lease_owner=$2', [id, owner])) return null;
        attempt.consult_only = true;
      }
      const assertion = await this.signAttempt(row, mode);
      if (mode === 'aplicar') {
        try {
          const person = await this.personById(row.person_id);
          const current = person && await this.context(person, row.tool_name, row.tool_id, row.tool_version, row.capability, row.capability_version);
          if (!this.enabled() || !current || this.now() - attempt.confirmed_at > 120_000 || JSON.stringify(current.cap) !== JSON.stringify(payload.catalogEntry)) mode = 'consultar';
        } catch (error) {
          if (['caja_revocada', 'caja_desactualizada'].includes(error.code)) mode = 'consultar'; else throw error;
        }
      }
      if (mode === 'consultar' && !attempt.consult_only
        && !await this.db.run('UPDATE team_action_attempts SET consult_only=true WHERE confirmation_id=$1 AND lease_owner=$2', [id, owner])) return null;
      const [lease] = await this.db.query(`SELECT 1 FROM team_action_attempts WHERE confirmation_id=$1 AND lease_owner=$2
        AND lease_until>$3 AND status IN ('en_curso','incierto')`, [id, owner, this.now()]);
      if (!lease) return null;
      const request = mode === 'aplicar' ? { modo: mode, confirm_token: payload.token, cuerpo: payload.cuerpo } : { modo: mode, confirm_token: payload.token };
      const result = await this.request(row.target, assertion, request, attempt.idempotency_key);
      let status = 'incierto', receipt = null, error = null, httpStatus = null;
      if (result.status === 200 && validReceipt(result.data)) {
        status = 'recibido';
        const { schema_version, recibo, resumen, deshacer } = result.data;
        receipt = JSON.stringify({ schema_version, recibo, resumen, deshacer });
      }
      else if (mode === 'consultar' && result.status === 404 && result.data?.error?.code === 'no_aplicada') status = 'no_aplicada';
      else if (mode === 'aplicar' && [409, 410].includes(result.status)
        && ['vista_previa_desactualizada', 'vista_previa_caducada', 'idempotencia_en_conflicto'].includes(result.data?.error?.code)) {
        status = 'error'; error = result.data.error.code; httpStatus = result.status;
      }
      if (status === 'incierto') {
        const resultState = await uncertain();
        return resultState && { ...resultState, response_invalid: result.invalid === true };
      }
      if (!await this.db.run('UPDATE team_action_attempts SET status=$2,receipt=$3,error_code=$4,http_status=$5,blocked_reason=NULL,lease_until=0,lease_owner=NULL WHERE confirmation_id=$1 AND lease_owner=$6',
        [id, status, receipt, error, httpStatus, owner])) return null;
      return { status, receipt, error_code: error, http_status: httpStatus, response_invalid: result.invalid === true };
    } catch {
      try { if (!await active()) return await blocked(); } catch { /* Retry later if status cannot be read. */ }
      return await uncertain();
    }
  }

  async recoverPending() {
    const now = this.now();
    await this.db.run(`UPDATE team_action_attempts a SET status='incierto',blocked_reason='persona_inactiva',consult_only=true,lease_until=0,lease_owner=NULL
      WHERE a.status IN ('en_curso','incierto') AND a.blocked_reason IS NULL AND a.lease_until<=$1
      AND NOT EXISTS (SELECT 1 FROM oiksys_users u WHERE u.id::text=a.person_id::text AND u.status='active')`, [now]);
    await this.db.run(`UPDATE team_action_attempts a SET blocked_reason=NULL,next_retry_at=$1
      WHERE a.status='incierto' AND a.blocked_reason='persona_inactiva'
      AND EXISTS (SELECT 1 FROM oiksys_users u WHERE u.id::text=a.person_id::text AND u.status='active')`, [now]);
    const rows = await this.db.query(`SELECT confirmation_id FROM team_action_attempts
      WHERE status IN ('en_curso','incierto') AND blocked_reason IS NULL AND lease_until<=$1 AND next_retry_at<=$1
      ORDER BY next_retry_at,confirmation_id LIMIT 20`, [now]);
    for (const row of rows) await this.recover(row.confirmation_id);
  }
}
