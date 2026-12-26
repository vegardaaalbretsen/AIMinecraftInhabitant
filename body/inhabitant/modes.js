// Which Mindcraft modes this body keeps. A mode that makes a choice for the character is off.
// Every mode in Mindcraft's modes_list must be listed here; a test fails when upstream adds one.
export const MODES = {
  // Reflexes that keep it alive. Kept.
  self_preservation: true, // out of lava, fire and water; away from danger at low health
  unstuck: true,           // gets free when it has not moved for a while
  self_defense: true,      // fights back against a hostile that is attacking it
  // Animation only: turns its head toward nearby creatures when idle. Changes nothing in the world.
  idle_staring: true,
  // Choices. Off: the character decides these itself, or not at all.
  cowardice: false,        // running from every hostile is temperament, not a reflex
  aggression: false,       // attacking hostiles that are not attacking it
  hunting: false,          // killing animals when idle
  item_collecting: false,  // picking up items when idle
  torch_placing: false,    // placing torches when idle
  elbow_room: false,       // moving away from players: how sociable it is
  door_closing: false,     // closing doors behind it: how tidy it is
  cheat: false,            // /setblock and /tp. Never allowed.
};
