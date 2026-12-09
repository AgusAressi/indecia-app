import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenUsers, passwordResetMessage, reasonValid, revokedMessage, temporaryPasswordValid, userActions, usersListPath, usersMode, usersNavLabel } from '../src/features/users/users.ts';

// F3.8 (decisiones 7 y 8, D-140, CP-SEG-07): qué muestra "Usuarios y accesos" ("Contraseñas de vendedoras" para Administración) según el permiso. La API controla igual.
const SUPER = ['users.manage', 'users.reset_seller_password'];
const ADMIN = ['users.reset_seller_password', 'finance.read'];
const SELLER = ['sales.write'];

test('Superadmin entra en modo completo; Administración, en el restringido; la vendedora no ve Usuarios', () => {
  assert.equal(usersMode(SUPER), 'full');
  assert.equal(usersMode(['users.manage']), 'full');
  assert.equal(usersMode(ADMIN), 'sellers');
  assert.equal(usersMode(SELLER), null);
  assert.equal(canOpenUsers(ADMIN), true);
  assert.equal(canOpenUsers(SELLER), false);
  assert.equal(usersListPath('full'), '/admin/users');
  assert.equal(usersListPath('sellers'), '/admin/users/sellers');
});

test('El menú dice "Usuarios y accesos" a Superadmin y "Contraseñas de vendedoras" a Administración (RT-14)', () => {
  assert.equal(usersNavLabel('full'), 'Usuarios y accesos');
  assert.equal(usersNavLabel('sellers'), 'Contraseñas de vendedoras');
});

test('Superadmin: editar, reiniciar y cerrar sesiones de los demás, nada sobre su propia cuenta', () => {
  assert.deepEqual(userActions('full', { id: '2', role: 'ADMIN' }, '1'), ['edit', 'resetPassword', 'revokeSessions']);
  assert.deepEqual(userActions('full', { id: '3', role: 'SELLER' }, '1'), ['edit', 'resetPassword', 'revokeSessions']);
  assert.deepEqual(userActions('full', { id: '1', role: 'SUPERADMIN' }, '1'), []);
});

test('Administración: solo "Reiniciar contraseña" y solo con una vendedora', () => {
  assert.deepEqual(userActions('sellers', { id: '3', role: 'SELLER' }, '2'), ['resetPassword']);
  assert.deepEqual(userActions('sellers', { id: '4', role: 'ADMIN' }, '2'), []);
  assert.deepEqual(userActions('sellers', { id: '1', role: 'SUPERADMIN' }, '2'), []);
  assert.deepEqual(userActions('sellers', { id: '2', role: 'ADMIN' }, '2'), []);
});

test('Contraseña temporal con las reglas de la creación (12 a 128) y motivo de 3 a 255', () => {
  assert.equal(temporaryPasswordValid('a'.repeat(11)), false);
  assert.equal(temporaryPasswordValid('a'.repeat(12)), true);
  assert.equal(temporaryPasswordValid('a'.repeat(128)), true);
  assert.equal(temporaryPasswordValid('a'.repeat(129)), false);
  assert.equal(reasonValid('  ab  '), false);
  assert.equal(reasonValid('abc'), true);
  assert.equal(reasonValid('a'.repeat(255)), true);
  assert.equal(reasonValid('a'.repeat(256)), false);
});

test('Los mensajes de confirmación', () => {
  assert.equal(revokedMessage(3, 'vendedora1'), 'Se cerraron 3 sesiones de vendedora1.');
  assert.equal(revokedMessage(1, 'vendedora1'), 'Se cerró 1 sesión de vendedora1.');
  assert.equal(revokedMessage(0, 'vendedora1'), 'vendedora1 no tenía sesiones abiertas.');
  assert.equal(revokedMessage(Number.NaN, 'vendedora1'), 'Se cerraron las sesiones de vendedora1.');
  assert.match(passwordResetMessage('vendedora1'), /vendedora1 va a tener que cambiarla al entrar y sus sesiones se cerraron/);
});

test('Los códigos de las acciones de Usuarios tienen su texto; los demás van al mensaje general', async () => {
  const { userActionError } = await import('../src/features/users/users.ts');
  assert.equal(userActionError('TARGET_NOT_SELLER', 'x'), 'Solo podés reiniciar la contraseña de una vendedora.');
  assert.equal(userActionError('SELF_NOT_ALLOWED', 'x'), 'Esta acción no se puede hacer sobre tu propia cuenta.');
  assert.equal(userActionError('TEMPORARY_PASSWORD_PENDING', 'x'), 'Tiene una contraseña temporal pendiente: reiniciala vos antes de cambiarle el rol.');
  assert.equal(userActionError('OTRO', 'general'), 'general');
  assert.equal(userActionError(undefined, 'general'), 'general');
});

// D-152: en la demo pública la API responde 403 DEMO_USERS_LOCKED; la pantalla (usuarios y cambio de contraseña) muestra el motivo, no el 403 genérico.
test('El bloqueo de la demo muestra el mensaje del servidor en vez del 403 genérico', async () => {
  const { userActionError } = await import('../src/features/users/users.ts');
  const { ApiError, errorMessage } = await import('../src/api.ts');
  const failure = new ApiError(403, 'DEMO_USERS_LOCKED');
  assert.match(errorMessage(failure), /No tenés permiso/);
  assert.equal(userActionError(failure.code, errorMessage(failure)), 'En la demo no se pueden modificar usuarios.');
  assert.match(userActionError(new ApiError(403).code, errorMessage(new ApiError(403))), /No tenés permiso/);
});
