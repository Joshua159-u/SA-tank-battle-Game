// Independent session data for each mode. Shared gameplay systems (vehicles,
// terrain, damage, HUD and deployment UI) stay common; mode progress does not.
const createSession = () => ({
  match: null,
  dead: new Set(),
  deploy: {
    selectedVehicle: null,
    spawn: 1,
    map: 'auto',
    airSpawn: 'air'
  }
});

export function createModeSessions() {
  const sessions = {
    singlePlayer: createSession(),
    multiplayerBattle: createSession(),
    multiplayerFreePlay: createSession()
  };
  let activeName = 'singlePlayer';

  return {
    activate(name) {
      if (!Object.prototype.hasOwnProperty.call(sessions, name)) {
        throw new Error('Unknown game mode session: ' + name);
      }
      activeName = name;
      return sessions[activeName];
    },
    current() {
      return sessions[activeName];
    }
  };
}
