import { createSurveyMissions } from '../../core/Mission.js'

export const SCAN_RANGE = 15
export const SCAN_SECONDS = 3
export const BASE_RANGE = 3

// Add future missions here; world anchors are supplied by the expedition scene.
export function createMarsMissionDefinitions(signals, base) {
  return createSurveyMissions([
    { id: 'survey-01', number: '01', signalId: 'signal01', label: 'mars.signal01', discovery: 'mars.discovery', radius: SCAN_RANGE, prompt: 'mars.scan_anomaly' },
    { id: 'survey-02', number: '02', signalId: 'signal02', label: 'mars.signal02', discovery: 'mars.discovery02', radius: 8, prompt: 'game.scan_target' },
  ], signals, base, SCAN_SECONDS, BASE_RANGE)
}
