import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { projectMaterialParameterSchema } from '@forgeax/engine/types';

async function readMaterials(directory) {
  const materials = new Map();
  const programs = new Map();
  const conflicts = [];
  for (const filename of (await readdir(directory)).filter((name) => name.endsWith('.pack.json'))) {
    const source = await readFile(join(directory, filename));
    const content = source.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(source) : source;
    const pack = JSON.parse(content.toString());
    if (!Array.isArray(pack.pack?.assets) || !Array.isArray(pack.programs)) continue;
    for (const { guid, kind, payload } of pack.pack.assets) {
      if (kind !== 'material' || !payload.cooked) continue;
      const { parameterContract, programs: indices } = payload.cooked;
      const schema = projectMaterialParameterSchema(parameterContract.parameters, guid, 'runtime')
        .unwrap()
        .map(({ default: _default, ...parameter }) => parameter);
      const identity = JSON.stringify(schema);
      const digests = [];
      for (const index of indices) {
        const { specializationKey, artifact } = pack.programs[index];
        digests.push(artifact.digest);
        const previous = programs.get(specializationKey);
        if (!previous) programs.set(specializationKey, { guid, identity, schema });
        else if (identity !== previous.identity) {
          conflicts.push({ specializationKey, materials: [previous.guid, guid], schemas: [previous.schema, schema] });
        }
      }
      materials.set(guid, { values: parameterContract.values, digests: digests.sort() });
    }
  }
  return { materials, programs: programs.size, conflicts };
}

const [candidateDir = 'dist/assets', referenceDir] = process.argv.slice(2);
const result = await readMaterials(candidateDir);
const report = {
  materials: result.materials.size,
  programKeys: result.programs,
  schemaConflicts: result.conflicts.length,
  firstConflict: result.conflicts[0],
};
if (referenceDir) {
  const reference = await readMaterials(referenceDir);
  for (const [guid, expected] of reference.materials) {
    assert.deepEqual(result.materials.get(guid), expected, `Original material or shader bytes changed for ${guid}`);
  }
  report.referenceConflicts = reference.conflicts.length;
  report.unchangedMaterials = reference.materials.size;
}
console.log(JSON.stringify(report, null, 2));
assert(result.materials.size > 0, 'The build must contain real materials');
assert.equal(result.conflicts.length, 0, 'One program key refers to more than one runtime parameter schema');
