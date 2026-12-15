import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUnitSystem, toggleUnitSystem, ftToM, mToFt, miToKm, kmToMi,
         cToF, fToC, unitLabels, formatAltitudeFt, formatAltitudeM,
         formatAltitudePairFt, formatAltitudeAxisFt, formatDistanceKm,
         formatTempC, ftToAltitudeInput, altitudeInputToFt,
         convertAltitudeInput } from '../units.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b}`);

test('systems: normalize + toggle', () => {
  assert.equal(normalizeUnitSystem('si'), 'si');
  assert.equal(normalizeUnitSystem('imperial'), 'imperial');
  assert.equal(normalizeUnitSystem('junk'), 'imperial');
  assert.equal(normalizeUnitSystem(null), 'imperial');
  assert.equal(toggleUnitSystem('si'), 'imperial');
  assert.equal(toggleUnitSystem('imperial'), 'si');
  assert.deepEqual(unitLabels('si'), { altitude: 'm', distance: 'km', temperature: '°C', system: 'SI' });
  assert.deepEqual(unitLabels('imperial'), { altitude: 'ft', distance: 'mi', temperature: '°F', system: 'Imperial' });
});

test('conversions round-trip', () => {
  near(mToFt(ftToM(10152)), 10152);
  near(ftToM(mToFt(3094)), 3094);
  near(kmToMi(miToKm(11.6)), 11.6);
  near(fToC(cToF(-10)), -10);
  near(ftToM(10000), 3048);
  near(cToF(0), 32); near(fToC(212), 100);
  assert.equal(ftToM(null), null); assert.equal(cToF(null), null);
});

test('formatting altitude/gain/pair/axis', () => {
  assert.equal(formatAltitudeFt(10152, 'imperial'), '10,152 ft');
  assert.equal(formatAltitudeFt(10152, 'si'), '3,094 m');
  assert.equal(formatAltitudeFt(null, 'si'), '–');
  assert.equal(formatAltitudeM(3094, 'si'), '3,094 m');
  assert.equal(formatAltitudeM(1000, 'imperial'), '3,281 ft');
  assert.equal(formatAltitudePairFt(10152, 13185, 'imperial'), '10,152/13,185 ft');
  assert.equal(formatAltitudePairFt(10152, null, 'si'), '3,094/– m');
  assert.equal(formatAltitudeAxisFt(10000, 'imperial'), '10k ft');
  assert.equal(formatAltitudeAxisFt(10000, 'si'), '3.0k m');
  assert.equal(formatAltitudeAxisFt(0, 'si'), '0k m');
});

test('formatting distance + temperature', () => {
  assert.equal(formatDistanceKm(10, 'si'), '10.0 km');
  assert.equal(formatDistanceKm(16.09344, 'imperial'), '10.0 mi');
  assert.equal(formatDistanceKm(null, 'si'), '–');
  assert.equal(formatTempC(0, 'si'), '0°C');
  assert.equal(formatTempC(0, 'imperial'), '32°F');
  assert.equal(formatTempC(-17.7, 'imperial'), '0°F');
});

test('form input conversion: display in chosen unit, store feet', () => {
  assert.equal(ftToAltitudeInput(10152, 'imperial'), 10152);
  assert.equal(ftToAltitudeInput(10152, 'si'), 3094);
  assert.equal(ftToAltitudeInput(null, 'si'), '');
  assert.equal(altitudeInputToFt('10152', 'imperial'), 10152);
  assert.equal(altitudeInputToFt('3094', 'si'), 10151); // 3094 m = 10,150.9 ft
  assert.equal(altitudeInputToFt('', 'si'), null);
  // round-trip within rounding
  assert.ok(Math.abs(altitudeInputToFt(ftToAltitudeInput(22841, 'si'), 'si') - 22841) <= 2);
  // toggling re-expresses, never reinterprets
  assert.equal(convertAltitudeInput('10152', 'imperial', 'si'), 3094);
  assert.equal(convertAltitudeInput('3094', 'si', 'imperial'), 10151);
  assert.equal(convertAltitudeInput('', 'si', 'imperial'), '');
});
