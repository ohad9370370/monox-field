import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, PERMISSIONS, USER_PROFILES, defaultPermsFor, permsForProfile, can, authErrorText, validateUserForm, diffUser } from './core.js';

const okForm = { name: 'עידו', email: 'ido@example.com', profile: 'field', domains: ['building'], perms: permsForProfile('field') };

test('validateUserForm: טופס תקין עובר', () => {
  assert.equal(validateUserForm(okForm), '');
  assert.equal(validateUserForm({ ...okForm, email: undefined }), ''); // עריכה — המייל לא נשלח
});

test('validateUserForm: חוסרים נתפסים', () => {
  assert.notEqual(validateUserForm({ ...okForm, name: '  ' }), '');
  assert.notEqual(validateUserForm({ ...okForm, email: 'לא-מייל' }), '');
  assert.notEqual(validateUserForm({ ...okForm, profile: 'boss' }), '');
  assert.notEqual(validateUserForm({ ...okForm, domains: [] }), '');
});

test('validateUserForm: מנהל לא נועל את עצמו בחוץ', () => {
  const self = { profile: 'exec', domains: ['building', 'care'], perms: { manageUsers: true } };
  const form = { name: 'אוהד', profile: 'exec', domains: ['building', 'care'], perms: permsForProfile('exec') };
  assert.equal(validateUserForm(form, self), '');
  assert.match(validateUserForm({ ...form, perms: { ...form.perms, manageUsers: false } }, self), /ניהול המשתמשים/);
  assert.match(validateUserForm({ ...form, domains: ['building'] }, self), /מחלקה/);
  assert.equal(validateUserForm({ ...form, domains: ['building', 'care', 'agriculture'] }, self), ''); // הוספה מותרת
});

test('diffUser: רק מה שהשתנה, וברירת מחדל ≠ שינוי', () => {
  const before = { name: 'אוהד', profile: 'exec', domains: ['care', 'building'], perms: { manageUsers: true } };
  const same = { name: 'אוהד', profile: 'exec', domains: ['building', 'care'], perms: permsForProfile('exec') };
  assert.deepEqual(diffUser(before, same), {});
  const changed = { ...same, name: 'אוהד כ', perms: { ...same.perms, approveRewards: false } };
  assert.deepEqual(diffUser(before, changed), {
    name: { from: 'אוהד', to: 'אוהד כ' },
    perms: { approveRewards: { from: true, to: false } },
  });
});

test('esc: בורח מכל תו מסוכן', () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
});

test('esc: ריק ולא-מחרוזת', () => {
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
  assert.equal(esc('תאגיד א'), 'תאגיד א');
});

test('הרשאות: 17 מפתחות, וכל פרופיל מגדיר את כולם', () => {
  const keys = PERMISSIONS.map((p) => p.key);
  assert.equal(keys.length, 17);
  assert.equal(new Set(keys).size, 17);
  for (const profile of Object.keys(USER_PROFILES)) {
    assert.deepEqual(Object.keys(permsForProfile(profile)).sort(), [...keys].sort(), profile);
  }
});

test('הנהלה = מנהל מחלקה + manageUsers, ותו לא', () => {
  const exec = permsForProfile('exec');
  const manager = permsForProfile('manager');
  const diff = Object.keys(exec).filter((k) => exec[k] !== manager[k]);
  assert.deepEqual(diff, ['manageUsers']);
  assert.equal(exec.manageUsers, true);
});

test('איש שטח לא מנהל משתמשים; פרופיל לא מוכר = איש שטח', () => {
  assert.equal(permsForProfile('field').manageUsers, false);
  assert.deepEqual(permsForProfile('???'), defaultPermsFor('field'));
});

test('can: ערך מפורש גובר על הפרופיל, בשני הכיוונים', () => {
  assert.equal(can('manageUsers', { profile: 'exec' }), true);
  assert.equal(can('manageUsers', { profile: 'exec', perms: { manageUsers: false } }), false);
  assert.equal(can('viewPerformance', { profile: 'field', perms: { viewPerformance: true } }), true);
  assert.equal(can('manageUsers', null), false);
});

test('authErrorText: סיסמה שגויה ומשתמש לא קיים נראים אותו דבר', () => {
  assert.equal(authErrorText('auth/invalid-credential'), authErrorText('auth/user-not-found'));
  assert.equal(authErrorText('auth/something-new'), 'משהו השתבש. נסו שוב');
});
