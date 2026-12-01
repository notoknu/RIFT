// Public runtime pins for read-only observations; NOT a financial execution release.
export const CURVE_READ_PINS=Object.freeze({
  "bonding": "0xa18f14a35853bc619132ba9e126bf2ec63183c8e",
  "bondingRuntimeHash": "0xee8a105971995661291a9f284262a87abf2381b3cdc93b2c8fbeffe4cd636dd9",
  "bondingImplementation": "0x188ea72a26448012431be4d4caabe78421fa36b6",
  "bondingImplementationHash": "0x83e92a6853e5aa88b4974e7dddfb9fce06625600ee6fc8709080fe12947c5e71",
  "factory": "0x227205a020bd5522e45436176d85603d2dcc43c5",
  "factoryRuntimeHash": "0xee8a105971995661291a9f284262a87abf2381b3cdc93b2c8fbeffe4cd636dd9",
  "factoryImplementation": "0x823ee5d7765faa241a23b1e73244527321485f15",
  "factoryImplementationHash": "0x92dc4f3bc3d233da7330c87e773b19423e67d7a966093a26a8f7bfbe739f5ca9",
  "observedBlock": 108743483,
  "scope": "Cronos Launch read-only observation; not a trading release or audit"
});
// Sell allowance is consumed by the launch router, NOT the bonding entrypoint.
// Observed runtime pin for read-only feasibility; not an approval/execution release.
export const CURVE_SPENDER_READ_PIN=Object.freeze({address:'0xe39873ffe547cecdba62e032b08c332c597ea695',runtimeHash:'0xee8a105971995661291a9f284262a87abf2381b3cdc93b2c8fbeffe4cd636dd9',implementation:'0xbb5660616864e13550700ae985545c29b8959e2e',implementationHash:'0x9eae8de5a378e28b6055b2055562d274cffd3f3be355d31279b78b4cd76e3053'});
