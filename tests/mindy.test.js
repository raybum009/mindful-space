import test from 'node:test';
import assert from 'node:assert/strict';
import { getMindyReply, getMindySafetyReply } from '../js/script.js';

test('Mindy recognises common Indonesian emotional keywords', () => {
  assert.match(getMindyReply('Halo Mindy'), /Selamat datang/);
  assert.match(getMindyReply('Aku merasa sangat sedih hari ini'), /turut prihatin/);
  assert.match(getMindyReply('Aku cemas sekali'), /Rasa cemas/);
  assert.match(getMindyReply('Saya merasa kesepian'), /Merasa kesepian/);
});

test('Mindy prioritises safety responses and falls back without diagnosis', () => {
  assert.match(getMindyReply('Saya ingin menyakiti diri'), /layanan darurat/);
  assert.match(getMindyReply('cerita lain'), /bisa ceritakan sedikit lebih banyak/i);
  assert.doesNotMatch(getMindyReply('saya sedang cemas'), /diagnosis|psikolog/);
});

test('Mindy only uses the local safety response for crisis messages', () => {
  assert.match(getMindySafetyReply('Saya ingin menyakiti diri'), /layanan darurat/);
  assert.equal(getMindySafetyReply('Saya sedang merasa cemas'), null);
});
