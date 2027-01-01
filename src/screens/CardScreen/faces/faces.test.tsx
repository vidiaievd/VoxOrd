import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { useCardFace, type CardFace } from './index';

let mockExperiments: Record<string, boolean> = {};
jest.mock('../../../hooks/useSettings', () => ({ useSettings: () => ({ experiments: mockExperiments }) }));
jest.mock('./flip/FlipFace', () => ({ FlipFace: () => null }));
jest.mock('./halves/HalvesFace', () => ({ HalvesFace: () => null }));

function faceFor(experiments: Record<string, boolean>): CardFace {
  mockExperiments = experiments;
  let face!: CardFace;
  const Probe = () => {
    face = useCardFace();
    return null;
  };
  act(() => {
    renderer.create(<Probe />);
  });
  return face;
}

it('is the turning card until «Card in two halves» is switched on', () => {
  const { FlipFace } = jest.requireMock('./flip/FlipFace');
  const { HalvesFace } = jest.requireMock('./halves/HalvesFace');
  expect(faceFor({})).toBe(FlipFace);
  expect(faceFor({ cardHalves: false })).toBe(FlipFace);
  expect(faceFor({ cardHalves: true })).toBe(HalvesFace);
});
