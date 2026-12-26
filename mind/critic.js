// The build critic (prompt 02b, step 6): looks at a picture of what was built and says what is wrong with it,
// compared with the design. It judges only whether the building matches its description and whether something is
// broken or in the way. It never judges taste: the style is the character's own.
import { readFileSync } from 'node:fs';
import { parseAnswer } from './prompts.js';

export const CRITIC_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['looks_like', 'problems', 'acceptable'],
  properties: {
    looks_like: { type: 'string' },
    problems: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['what', 'where'], properties: { what: { type: 'string' }, where: { type: 'string' } } } },
    acceptable: { type: 'boolean' },
  },
};

export function criticMessages(design, image) {
  const system = `You look at a picture of something built in Minecraft and compare it with its description. Say in a few words what it looks like, without repeating the description's words for it. Then list what is wrong: holes, missing or broken parts, blocks that do not belong (scaffolding, dirt, leaves, stray blocks), parts that differ from the description, things in the way. Do not judge taste, style or beauty. A part the picture does not show (behind the building, outside the picture) is not a problem: list only what you can see is wrong. Say acceptable is true when nothing is broken or missing that the picture shows. Answer with JSON only.`;
  const text = `The description:\n${JSON.stringify(design, null, 1)}`;
  return [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` } }] }];
}

/** Asks the build critic about one picture. @returns {Promise<{looks_like:string, problems:{what:string, where:string}[], acceptable:boolean}>} */
export async function critique(queue, { design, file, maxTokens = 4000, eventId = null }) {
  const res = await queue.call('build_critic', {
    messages: criticMessages(design, readFileSync(file)),
    response_format: { type: 'json_schema', json_schema: { name: 'critic', strict: true, schema: CRITIC_SCHEMA } },
    max_tokens: maxTokens, temperature: 0.2,
  }, { event_id: eventId });
  const a = parseAnswer(res.text);
  return { looks_like: String(a.looks_like ?? ''), problems: Array.isArray(a.problems) ? a.problems : [], acceptable: !!a.acceptable };
}
