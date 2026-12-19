import { BasePlanet } from '../base/BasePlanet.js';

export class Mars extends BasePlanet {
  constructor(radius, scene) {
    super('mars', radius, scene);
  }

  create(texture) {
    return this.createMesh(texture);
  }
}
