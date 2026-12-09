"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const simulator = require("../static/simulator.js");

function copyScenarios() {
  return JSON.parse(JSON.stringify(simulator.scenarios));
}

const expectedScores = {
  "parcel-reroute": {opening: [-2, 0, 2, 1], followup: [-2, 0, 2, 2]},
  "campus-access": {opening: [-2, 0, 2, 2], followup: [-1, 0, 2, 1]},
  "scholarship-fee": {opening: [-2, 1, 2, 1], followup: [-2, 0, 2, 1]},
  "marketplace-release": {opening: [-2, 1, 2, 2], followup: [-2, 0, 2, 2]},
  "task-deposit": {opening: [-2, 1, 2, 1], followup: [-2, 0, 1, 2]},
  "friend-emergency": {opening: [-2, 0, 2, 2], followup: [-2, 1, 2, 2]},
  "bank-alert": {opening: [-2, 1, 2, 2], followup: [-2, 0, 2, 2]},
  "event-ticket": {opening: [-2, 1, 2, 2], followup: [-2, 0, 2, 1]},
  "transit-fine": {opening: [-2, 0, 2, 1], followup: [-2, 0, 1, 2]},
  "remote-support": {opening: [-2, 2, 2, 1], followup: [-2, 1, 2, 2]},
  "account-recovery": {opening: [-2, 1, 2, 2], followup: [-2, 1, 2, 1]},
  "community-donation": {opening: [-2, 1, 2, 2], followup: [-2, 1, 2, 2]}
};

test("all authored bilingual scenarios have contextual scores and validated path metadata", () => {
  assert.ok(simulator.scenarios.length >= 10);
  const metadata = simulator.validateScenarios(simulator.scenarios);
  for (const scenario of simulator.scenarios) {
    const scenarioMetadata = metadata[scenario.id];
    const expected = expectedScores[scenario.id];
    const expectedMinimum = Math.min(...expected.opening) + Math.min(...expected.followup);
    const expectedMaximum = Math.max(...expected.opening) + Math.max(...expected.followup);
    assert.deepEqual({...scenarioMetadata.decisionBounds}, {min: 2, max: 2});
    assert.deepEqual(
      {...scenarioMetadata.scoreBounds},
      {min: expectedMinimum, max: expectedMaximum},
      scenario.id + " score bounds"
    );
    assert.equal(scenarioMetadata.terminalCount, 4);
    for (const nodeId of ["opening", "followup"]) {
      const expected = expectedScores[scenario.id][nodeId];
      assert.deepEqual(
        simulator.actions.map(action => scenario.nodes[nodeId].choices[action].points),
        expected,
        scenario.id + " " + nodeId + " contextual score outcomes"
      );
    }
    assert.ok(Object.isFrozen(scenario.nodes.opening.choices.trust.feedback));
  }
});

test("validation rejects invalid targets, unreachable nodes, cycles, scores, and translations", () => {
  const missingTarget = copyScenarios();
  missingTarget[0].nodes.opening.choices.trust.next = "missing";
  assert.throws(() => simulator.validateScenarios(missingTarget), /invalid branch target/);

  const unreachable = copyScenarios();
  unreachable[0].nodes.orphan = {
    type: "ending",
    messages: [{sender: {en: "Simulation", ko: "시뮬레이션"}, text: {en: "Unused", ko: "사용되지 않음"}}],
    next: null
  };
  assert.throws(() => simulator.validateScenarios(unreachable), /unreachable nodes/);

  const cycle = copyScenarios();
  cycle[0].nodes.opening.choices.trust.next = "opening";
  assert.throws(() => simulator.validateScenarios(cycle), /cycle/);

  const nonTerminalEnding = copyScenarios();
  nonTerminalEnding[0].nodes.ending_trust.next = "followup";
  assert.throws(() => simulator.validateScenarios(nonTerminalEnding), /must be terminal/);

  const excessivePoints = copyScenarios();
  excessivePoints[0].nodes.opening.choices.trust.points = 3;
  assert.throws(() => simulator.validateScenarios(excessivePoints), /invalid choice or score/);

  const missingTranslation = copyScenarios();
  missingTranslation[0].title.ko = " ";
  assert.throws(() => simulator.validateScenarios(missingTranslation), /English and Korean text/);
});

test("validated metadata supports scenarios with different decision counts", () => {
  const scenarios = copyScenarios();
  const scenario = scenarios[0];
  const opening = scenario.nodes.opening;
  for (const nodeId of Object.keys(scenario.nodes)) {
    if (nodeId !== "opening" && nodeId !== "ending_trust") delete scenario.nodes[nodeId];
  }
  for (const action of simulator.actions) opening.choices[action].next = "ending_trust";

  const metadata = simulator.validateScenarios(scenarios)[scenario.id];
  assert.deepEqual({...metadata.decisionBounds}, {min: 1, max: 1});
  assert.deepEqual({...metadata.scoreBounds}, {min: -2, max: 2});
  assert.equal(metadata.terminalCount, 1);
});

test("invalid decisions are rejected and a completed node cannot score twice", () => {
  const session = simulator.createSession("parcel-reroute");
  assert.throws(() => simulator.selectChoice(session, "unknown"), /Invalid simulator choice/);
  assert.equal(session.score, 0);
  assert.equal(session.decisions.length, 0);
  const invalidScore = simulator.createSession("parcel-reroute");
  invalidScore.score = NaN;
  assert.throws(() => simulator.selectChoice(invalidScore, "investigate"), /validated bounds/);

  simulator.selectChoice(session, "investigate");
  assert.equal(session.score, 2);
  assert.equal(session.nodeId, "response_investigate");
  assert.throws(() => simulator.selectChoice(session, "investigate"), /already been completed/);

  simulator.advance(session);
  assert.equal(session.nodeId, "followup");
  assert.throws(() => simulator.advance(session), /no continuation/);
  simulator.selectChoice(session, "report");
  assert.equal(session.score, 4);
  assert.equal(session.status, "complete");
  assert.throws(() => simulator.selectChoice(session, "report"), /not accepting choices/);
});

test("every scenario's path outcomes stay within exact validated minimum and maximum scores", () => {
  for (const scenario of simulator.scenarios) {
    const metadata = simulator.getScenarioMetadata(scenario.id);
    const pathScores = [];
    for (const firstAction of simulator.actions) {
      for (const secondAction of simulator.actions) {
        const session = simulator.createSession(scenario.id);
        simulator.selectChoice(session, firstAction);
        assert.equal(session.nodeId, "response_" + firstAction);
        simulator.advance(session);
        simulator.selectChoice(session, secondAction);
        assert.equal(session.nodeId, "ending_" + secondAction);
        assert.equal(session.status, "complete");
        assert.equal(session.decisions.length, 2);
        pathScores.push(session.score);
        assert.ok(session.score >= metadata.scoreBounds.min && session.score <= metadata.scoreBounds.max);
      }
    }
    assert.equal(Math.min(...pathScores), metadata.scoreBounds.min, scenario.id + " minimum score");
    assert.equal(Math.max(...pathScores), metadata.scoreBounds.max, scenario.id + " maximum score");
  }
});

test("replay creates an isolated session with a fully reset score and history", () => {
  const first = simulator.createSession("parcel-reroute");
  simulator.selectChoice(first, "trust");
  simulator.advance(first);
  simulator.selectChoice(first, "trust");
  assert.equal(first.score, -4);
  assert.equal(first.status, "complete");

  const replay = simulator.createSession("parcel-reroute");
  assert.notEqual(replay, first);
  assert.equal(replay.score, 0);
  assert.equal(replay.status, "playing");
  assert.deepEqual(replay.decisions, []);
  assert.deepEqual(replay.visitedNodes, []);
  assert.equal(replay.history.length, simulator.getScenario("parcel-reroute").nodes.opening.messages.length);
});
