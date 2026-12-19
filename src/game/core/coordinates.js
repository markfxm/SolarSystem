// Local X points east and negative Z points north. Distances are in metres.
export function landingPosition(world, { lat, lon }) {
  const metresPerDegree = Math.PI * world.radius / 180
  return {
    spawnX: (lon - world.longitude) * metresPerDegree,
    spawnZ: (world.latitude - lat) * metresPerDegree,
  }
}

export function surfaceCoordinates(world, { x, z }) {
  const degreesPerMetre = 180 / (Math.PI * world.radius)
  return {
    lat: world.latitude - z * degreesPerMetre,
    lon: (world.longitude + x * degreesPerMetre + 360) % 360,
  }
}
