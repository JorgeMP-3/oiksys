"""Cheap complete page census, SRS detail sample, and explicit API cost models."""
from __future__ import annotations

import math
import random
import re
import secrets
import statistics

from .importer import Importer
from .source import attachments
from .selection import ActiveWindow, read_active_pages


def estimate(values, population):
    n = len(values)
    point = population * statistics.mean(values) if n else 0.0
    if population == n or population == 0:
        low = high = point
    elif n < 2 or not any(values):
        low, high = 0.0, None
    else:
        error = 1.96 * population * math.sqrt((1 - n / population) * statistics.variance(values) / n)
        low, high = max(0.0, point - error), point + error
    return {'total': round(point, 2), 'interval_95_approx': [round(low, 2), round(high, 2) if high is not None else None]}


def scale_estimate(value, factor):
    return {'total': round(value['total'] * factor, 2), 'interval_95_approx': [
        round(v * factor, 2) if v is not None else None for v in value['interval_95_approx']]}


def canonical(name):
    return re.sub(r'^(grupo|grup)\s+', '', name.strip().casefold())


def forecast(counts, estimates, *, pages, discovery, plane_rpm, clickup_rpm, batch_size, project_count=1):
    n, top, memberships = counts['tasks'], counts['top_level'], counts['memberships']
    comments, assets, reads = (estimates[k]['total'] for k in ('comments', 'attachments', 'comment_api_requests'))
    source_calls = discovery + pages + n + reads
    # Each new piece: two lookups, POST, comment/asset listing. Each list
    # membership: list + POST. Each attachment: reserve, confirm, verify.
    # Budget 3 native metadata calls plus AV GET/PATCH per parent, and
    # 1 unassignment PATCH per piece. AV writes occur only for empty fields.
    plane_calls = 7 * project_count + 6 + 6 * n + 2 * memberships + comments + 3 * assets + 5 * top
    def request_interval():
        lows, highs = [], []
        for key in ('comments', 'attachments', 'comment_api_requests'):
            bounds = estimates[key].get('interval_95_approx', [estimates[key]['total']] * 2)
            lows.append(bounds[0]); highs.append(bounds[1])
        cu_low = discovery + pages + n + lows[2]
        pl_low = plane_calls - comments - 3 * assets + lows[0] + 3 * lows[1]
        if any(v is None for v in highs):
            return [math.ceil(cu_low), None], [math.ceil(pl_low), None]
        return [math.ceil(cu_low), math.ceil(discovery + pages + n + highs[2])], [math.ceil(pl_low), math.ceil(plane_calls - comments - 3 * assets + highs[0] + 3 * highs[1])]
    batches = math.ceil(n / batch_size) if n else 0
    visits = batch_size * batches * (batches - 1) / 2 + n
    existing_visits = max(0, visits - n)
    repeated_plane = plane_calls + existing_visits * (4 + memberships / n if n else 4) + 5 * top * max(0, batches - 1)
    def hours(cu, pl):
        return round(cu / clickup_rpm / 60 + pl / plane_rpm / 60, 2) if plane_rpm and clickup_rpm else None
    cu_bounds, pl_bounds = request_interval()
    return {'population': counts, 'requests_one_pass_model': {'clickup_v2': math.ceil(source_calls), 'plane_v1': math.ceil(plane_calls),
                'attachment_gets': round(assets), 'storage_posts': round(assets)},
            'request_sensitivity_from_component_intervals': {'clickup_v2': cu_bounds, 'plane_v1': pl_bounds},
            'hours_one_pass_sensitivity': [hours(cu_bounds[0], pl_bounds[0]), hours(cu_bounds[1], pl_bounds[1]) if cu_bounds[1] is not None and pl_bounds[1] is not None else None],
            'hours_one_pass_api_floor': hours(source_calls, plane_calls),
            'current_repeated_batch_cli': {'batch_size': batch_size, 'invocations': batches,
                'clickup_v2': math.ceil(source_calls * batches), 'plane_v1': math.ceil(repeated_plane),
                'hours_api_floor': hours(source_calls * batches, repeated_plane)},
            'assumptions': ['new_target_items', 'one_pass_is_cost_model_not_current_batch_implementation',
                'request_sensitivity_is_not_joint_95_confidence_interval',
                'metadata_budget_5_per_parent_including_audiovisual_get_patch', 'unassignment_budget_1_per_piece',
                'existing_lists_still_need_membership_checks', 'excludes_transfer_bytes_latency_retries_and_mapping_remediation']}


class Planner:
    def __init__(self, clickup, *, sample_size=200, seed=None, target_project=None, mapping=None, progress=None, active_days=None):
        self.clickup, self.sample_size = clickup, sample_size
        self.seed = seed if seed is not None else secrets.randbits(64)
        self.target_project, self.mapping = target_project, mapping or {}
        self.progress = progress or (lambda report: None)
        self.cache, self.population, self.records = {}, {}, []
        self.active_window = ActiveWindow(active_days) if active_days is not None else None
        self.all_groups = []
        self.report = {'version': 2, 'mode': 'census_and_sample', 'apply': False, 'complete': False,
            'phase': 'list_census', 'spaces': [], 'issues': [], 'totals': {'tasks': 0, 'open': 0, 'closed': 0,
            'subtasks': 0, 'top_level': 0, 'comments': None, 'attachments': None, 'tasks_created': 0,
            'comments_created': 0, 'attachments_created': 0},
            'sample': {'requested': sample_size, 'seed': self.seed, 'processed': 0, 'task_ids': []}}
        self.observations = {'comments': [], 'attachments': [], 'comment_api_requests': []}

    def metrics(self):
        return getattr(self.clickup.http, 'metrics', {'requests': 0, 'by_route': {}})

    def census(self, groups, *, selected):
        for group in groups:
            space_entry = {'space_id': str(group['space']['id']), 'project_id': None, 'lists': []}
            if selected:
                self.report['spaces'].append(space_entry)
            for source_list in group['lists']:
                lid = str(source_list['id'])
                if lid not in self.cache:
                    start = self.metrics()['by_route'].get('task_pages', 0)
                    keys = ('id', 'parent', 'status', 'assignees', 'tags', 'custom_fields', 'custom_item_id') if selected else ('id', 'parent', 'status')
                    rows = [{k: row[k] for k in keys if k in row} for row in self.clickup.tasks(lid, detail=False)]
                    self.cache[lid] = {'rows': rows, 'pages': self.metrics()['by_route'].get('task_pages', 0) - start}
                rows = self.cache[lid]['rows']
                counts = {'tasks': len(rows), 'closed': sum(r.get('status', {}).get('type') in ('done', 'closed') for r in rows),
                          'subtasks': sum(bool(r.get('parent')) for r in rows)}
                counts.update(open=counts['tasks'] - counts['closed'], top_level=counts['tasks'] - counts['subtasks'])
                entry = {**counts, 'list_id': lid, 'source_folder_id': source_list.get('source_folder_id'),
                    'task_ids': [], 'comments': None, 'attachments': None,
                    'mapping': {k: [] for k in ('states', 'members', 'labels', 'custom_fields', 'task_types')}}
                space_entry['lists'].append(entry)
                if selected:
                    for task in rows:
                        tid = str(task['id'])
                        if tid not in self.population:
                            self.population[tid] = {'task': task, 'comments': [], 'assets': [],
                                'space_id': space_entry['space_id'], 'list_id': lid, 'list': source_list,
                                'lists': [], 'entries': [], 'entry': entry, 'project': None}
                        record = self.population[tid]
                        record['lists'].append(source_list)
                        record['entries'].append(entry)
                    self.refresh_counts()
                self.progress(self.report)
        if selected:
            self.records = list(self.population.values())

    def refresh_counts(self):
        rows = [r['task'] for r in self.population.values()]
        self.report['totals'].update(tasks=len(rows),
            closed=sum(r.get('status', {}).get('type') in ('done', 'closed') for r in rows),
            subtasks=sum(bool(r.get('parent')) for r in rows))
        total = self.report['totals']
        total['open'] = total['tasks'] - total['closed']
        total['top_level'] = total['tasks'] - total['subtasks']

    def sample(self):
        self.report['phase'] = 'detail_sample'
        ids = sorted(self.population)
        selected = random.Random(self.seed).sample(ids, min(len(ids), self.sample_size))
        self.report['sample'].update(size=len(selected), population=len(ids), task_ids=selected)
        self.progress(self.report)
        for tid in selected:
            detail = self.clickup.detail(tid)
            start = self.metrics()['requests']
            comments = self.clickup.comments(tid)
            requests = self.metrics()['requests'] - start
            assets = attachments(detail, comments)
            self.observations['comments'].append(len(comments))
            self.observations['attachments'].append(len(assets))
            self.observations['comment_api_requests'].append(requests)
            self.report['sample']['processed'] += 1
            if self.report['sample']['processed'] % 10 == 0:
                self.progress(self.report)
        self.report['estimates'] = {k: estimate(v, len(ids)) for k, v in self.observations.items()}
        self.report['sample'].update(observed_comments=sum(self.observations['comments']),
            observed_attachments=sum(self.observations['attachments']),
            comment_api_requests=sum(self.observations['comment_api_requests']),
            method='simple_random_without_replacement', interval_method='normal_95_with_finite_population_correction',
            limitations=['approximate_for_skewed_counts', 'null_upper_if_zero_observed_and_not_census',
                         'no_inference_to_inaccessible_tasks', 'tasks_can_change_during_census'])
        self.report['phase'] = 'plane_resolution'
        self.progress(self.report)

    def read_source(self, groups, all_groups=None):
        if self.active_window:
            self.cache, self.report['selection'] = read_active_pages(self.clickup,
                [*groups, *(all_groups or [])], self.active_window)
            self.report['selection']['scope'] = 'all_clients' if all_groups else 'selected_sources'
        self.census(groups, selected=True)
        self.all_groups = all_groups or groups
        if all_groups:
            self.report['phase'] = 'all_clients_census'
            self.census(all_groups, selected=False)
        self.sample()
        self.report['clickup_http'] = self.metrics()

    def resolve(self, plane):
        resolver = Importer(self.clickup, plane, mapping=self.mapping, target_project=self.target_project)
        resolver.report['spaces'] = self.report['spaces']
        projects = {}
        for group in self.report['spaces']:
            # All selected sources represent this client when an explicit target is supplied.
            name = self.target_project or next(g['space']['name'] for g in self.all_groups if str(g['space']['id']) == group['space_id'])
            group['project_id'] = resolver.project({'id': group['space_id'], 'name': name})
            projects[group['space_id']] = group['project_id']
        for record in self.records:
            record['project'] = projects[record['space_id']]
        resolver.plan(self.records)
        self.report['issues'].extend(resolver.report['issues'])
        self.report['workspace_id'] = resolver.report.get('workspace_id')
        # Match other clients by their space name or audiovisual folder name. Only
        # unique name/identifier matches count; unmatched lists remain explicit.
        self.client_lists, self.unmapped_lists = {}, []
        for group in self.all_groups:
            for row in group['lists']:
                name = row.get('source_folder_name') or group['space']['name']
                matches = [p for p in resolver.projects or [] if canonical(p['name']) == canonical(name)
                           or canonical(p.get('identifier', '')) == canonical(name)]
                if len(matches) == 1:
                    self.client_lists.setdefault(str(matches[0]['id']), set()).add(str(row['id']))
                else:
                    self.unmapped_lists.append(str(row['id']))
        # The explicit client target takes precedence for its selected sources.
        for group in self.report['spaces']:
            if group['project_id']:
                self.client_lists.setdefault(group['project_id'], set()).update(l['list_id'] for l in group['lists'])
        explicitly_mapped = {l['list_id'] for g in self.report['spaces'] if g['project_id'] for l in g['lists']}
        self.unmapped_lists = [lid for lid in self.unmapped_lists if lid not in explicitly_mapped]
        self.report['phase'] = 'cost_estimate'

    def costs(self, audit, *, batch_size=10):
        plane_rpm = (audit.get('rate_limit') or {}).get('requests_per_minute')
        source_rpm = self.metrics().get('observed_limit_per_minute') or 100
        if not plane_rpm:
            self.report['issues'].append({'code': 'effective_plane_rate_unavailable'})
        # Conservative budget: configured client pacing can be slower than server quota.
        effective_plane = min(plane_rpm, 60 / 1.05) if plane_rpm else None
        effective_clickup = min(source_rpm, 60 / .65)
        self.report['rates'] = {'plane_v1_per_key': plane_rpm, 'plane_client_budget_per_minute': effective_plane,
                               'clickup_v2_per_token': source_rpm, 'clickup_client_budget_per_minute': effective_clickup,
                               'plane_throttle': audit.get('rate_limit')}
        if self.active_window:
            # The historical model assumes child pieces and repeated full imports;
            # it is not a capacity estimate for live campaigns with lightweight steps.
            self.report['load_estimate'] = {'available': False,
                'reason': 'historical_cost_model_not_applicable_to_active_steps'}
            self.report['plane_token'] = audit
            self.report['phase'] = 'done'
            self.report['complete'] = True
            self.progress(self.report)
            return
        counts = dict(self.report['totals'], memberships=sum(len(r['lists']) for r in self.records))
        counts = {k: counts[k] for k in ('tasks', 'top_level', 'subtasks', 'memberships')}
        discovery = self.metrics()['by_route'].get('discovery', 0)
        selected_lids = {l['list_id'] for g in self.report['spaces'] for l in g['lists']}
        pages = sum(self.cache[l]['pages'] for l in selected_lids)
        forecasts = {'selected_client': forecast(counts, self.report['estimates'], pages=pages, discovery=discovery,
            plane_rpm=effective_plane, clickup_rpm=effective_clickup, batch_size=batch_size)}
        all_ids, memberships = {}, 0
        for lids in self.client_lists.values():
            for lid in lids:
                memberships += len(self.cache[lid]['rows'])
                all_ids.update((str(r['id']), bool(r.get('parent'))) for r in self.cache[lid]['rows'])
        all_counts = {'tasks': len(all_ids), 'top_level': sum(not p for p in all_ids.values()),
                      'subtasks': sum(all_ids.values()), 'memberships': memberships}
        factor = len(all_ids) / counts['tasks'] if counts['tasks'] else 0
        projected = {key: scale_estimate(value, factor) for key, value in self.report['estimates'].items()}
        all_pages = sum(self.cache[l]['pages'] for lids in self.client_lists.values() for l in lids)
        forecasts['all_resolved_clients'] = forecast(all_counts, projected, pages=all_pages, discovery=discovery,
            plane_rpm=effective_plane, clickup_rpm=effective_clickup, batch_size=batch_size, project_count=len(self.client_lists))
        forecasts['all_resolved_clients']['sampling_assumption'] = 'selected_client_rates_transferred_to_other_clients_not_a_cross_client_confidence_interval'
        forecasts['all_resolved_clients']['project_ids'] = sorted(self.client_lists)
        forecasts['unmapped_list_ids'] = sorted(set(self.unmapped_lists))
        forecasts['all_clients_complete_coverage'] = not self.unmapped_lists
        # Even when some source groups cannot resolve by name, bound the visible
        # scope explicitly instead of pretending the mapped subset is everyone.
        visible = {str(row['id']): bool(row.get('parent')) for value in self.cache.values() for row in value['rows']}
        visible_counts = {'tasks': len(visible), 'top_level': sum(not p for p in visible.values()),
                          'subtasks': sum(visible.values()), 'memberships': sum(len(v['rows']) for v in self.cache.values())}
        visible_factor = len(visible) / counts['tasks'] if counts['tasks'] else 0
        visible_estimates = {key: scale_estimate(value, visible_factor) for key, value in self.report['estimates'].items()}
        forecasts['all_visible_sources_scope'] = forecast(visible_counts, visible_estimates,
            pages=sum(v['pages'] for v in self.cache.values()), discovery=discovery, plane_rpm=effective_plane,
            clickup_rpm=effective_clickup, batch_size=batch_size, project_count=len(self.client_lists))
        forecasts['all_visible_sources_scope']['sampling_assumption'] = 'selected_client_rates_transferred_to_all_visible_sources_including_unmapped_or_internal_work'
        self.report['load_estimate'] = forecasts
        self.report['plane_token'] = audit
        self.report['phase'] = 'done'
        self.report['complete'] = True
        self.progress(self.report)
