import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { GET as orgLevelsGet } from '@/app/api/v1/org-levels/route';
import { POST as orgUnitsPost } from '@/app/api/v1/org-units/route';
import { GET as settingsGet, PUT as settingsPut } from '@/app/api/v1/settings/route';

describe('4-Level Configuration Inheritance (Platform -> Institution -> Org Unit -> Course)', () => {
  let adminCookie = '';
  let instId = '';
  let unitId = '';

  beforeEach(async () => {
    await initFreshTestDb();
    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        institutionName: 'Config Academy',
        institutionSlug: 'config-acad',
        institutionType: 'university',
        adminDisplayName: 'Owner',
        adminEmail: 'owner@config.edu',
        adminPassword: 'Password123!',
      }),
    );
    const setupJson = await setupRes.json();
    instId = setupJson.institution.id;
    adminCookie = extractSessionCookie(setupRes);

    const lvlRes = await orgLevelsGet(makeJsonRequest('/api/v1/org-levels', 'GET', undefined, adminCookie));
    const { levels } = await lvlRes.json();

    const unitRes = await orgUnitsPost(
      makeJsonRequest(
        '/api/v1/org-units',
        'POST',
        { levelId: levels[0].id, code: 'ENG', name: 'Engineering' },
        adminCookie,
      ),
    );
    unitId = (await unitRes.json()).unit.id;
  });

  it('inherits platform defaults, overrides at institution & org unit, respects parent locks, and resets cleanly', async () => {
    // 1. Platform sets & locks grading pass threshold = 60
    const lockRes = await settingsPut(
      makeJsonRequest(
        '/api/v1/settings',
        'PUT',
        {
          key: 'grading.pass_threshold_percent',
          scopeType: 'platform',
          scopeId: 'global',
          institutionId: null,
          value: 60,
          isLocked: true,
        },
        adminCookie,
      ),
    );
    expect(lockRes.status).toBe(200);

    // 2. Institution attempt to override locked setting is rejected
    const blockedOverride = await settingsPut(
      makeJsonRequest(
        '/api/v1/settings',
        'PUT',
        {
          key: 'grading.pass_threshold_percent',
          scopeType: 'institution',
          scopeId: instId,
          institutionId: instId,
          value: 40,
        },
        adminCookie,
      ),
    );
    expect(blockedOverride.status).toBe(400);

    // 3. Institution overrides unlocked terminology.learner_label -> "Fellow"
    const instOverride = await settingsPut(
      makeJsonRequest(
        '/api/v1/settings',
        'PUT',
        {
          key: 'terminology.learner_label',
          scopeType: 'institution',
          scopeId: instId,
          institutionId: instId,
          value: 'Fellow',
        },
        adminCookie,
      ),
    );
    expect(instOverride.status).toBe(200);

    // Org unit inherits "Fellow" from institution
    const unitRead1 = await settingsGet(
      makeJsonRequest(`/api/v1/settings?scopeType=org_unit&orgUnitId=${unitId}`, 'GET', undefined, adminCookie),
    );
    const unitSettings1 = (await unitRead1.json()).settings;
    const learnerSetting1 = unitSettings1.find((s: { key: string }) => s.key === 'terminology.learner_label');
    expect(learnerSetting1.value).toBe('Fellow');
    expect(learnerSetting1.source).toBe('institution');
    expect(learnerSetting1.isOverridden).toBe(false);

    // 4. Org unit overrides terminology.learner_label -> "Cadet"
    const unitOverride = await settingsPut(
      makeJsonRequest(
        '/api/v1/settings',
        'PUT',
        {
          key: 'terminology.learner_label',
          scopeType: 'org_unit',
          scopeId: unitId,
          institutionId: instId,
          value: 'Cadet',
        },
        adminCookie,
      ),
    );
    expect(unitOverride.status).toBe(200);

    const unitRead2 = await settingsGet(
      makeJsonRequest(`/api/v1/settings?scopeType=org_unit&orgUnitId=${unitId}`, 'GET', undefined, adminCookie),
    );
    const learnerSetting2 = (await unitRead2.json()).settings.find(
      (s: { key: string }) => s.key === 'terminology.learner_label',
    );
    expect(learnerSetting2.value).toBe('Cadet');
    expect(learnerSetting2.source).toBe('org_unit');
    expect(learnerSetting2.isOverridden).toBe(true);

    // 5. Reset org unit back to inherited "Fellow"
    const resetRes = await settingsPut(
      makeJsonRequest(
        '/api/v1/settings',
        'PUT',
        {
          key: 'terminology.learner_label',
          scopeType: 'org_unit',
          scopeId: unitId,
          institutionId: instId,
          value: null,
          resetToInherited: true,
        },
        adminCookie,
      ),
    );
    expect(resetRes.status).toBe(200);

    const unitRead3 = await settingsGet(
      makeJsonRequest(`/api/v1/settings?scopeType=org_unit&orgUnitId=${unitId}`, 'GET', undefined, adminCookie),
    );
    const learnerSetting3 = (await unitRead3.json()).settings.find(
      (s: { key: string }) => s.key === 'terminology.learner_label',
    );
    expect(learnerSetting3.value).toBe('Fellow');
    expect(learnerSetting3.source).toBe('institution');
    expect(learnerSetting3.isOverridden).toBe(false);
  });
});
