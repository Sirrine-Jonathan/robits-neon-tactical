export const ADJECTIVES = [
    "Neon", "Cyber", "Tactical", "Electric", "Quantum", "Galactic",
    "Orbital", "Rogue", "Mecha", "Zero", "Null", "Binary",
    "Sonic", "Radiant", "Solar", "Lunar", "Void", "Hyper",
    "Mega", "Giga", "Iron", "Steel", "Chrome", "Plasma",
    "Laser", "Atomic", "Nuclear", "Cosmic", "Stellar", "Astral",
    "Digital", "Analog", "Virtual", "Synthetic", "Holographic",
    "Phantom", "Ghost", "Shadow", "Dark", "Light", "Bright",
    "Silent", "Loud", "Heavy", "Light", "Fast", "Slow",
    "Rapid", "Swift", "Turbo", "Nitro", "Speed", "Velocity",
    "Kinetic", "Potential", "Magnetic", "Gravitational", "Thermal",
    "Cryo", "Pyro", "Hydro", "Aero", "Geo", "Bio", "Techno"
];
export const NOUNS = [
    "Robits", "Circuits", "Vectors", "Glitches", "Protocols",
    "Drifters", "Raiders", "Hackers", "Systems", "Cores",
    "Nodes", "Signals", "Pulses", "Sparks", "Bolts", "Gears",
    "Pilots", "Units", "Drones", "Sentinels", "Machines",
    "Engines", "Motors", "Reactors", "Generators", "Turbines",
    "Thrusters", "Rockets", "Missiles", "Lasers", "Blasters",
    "Cannons", "Guns", "Rifles", "Pistols", "Swords", "Blades",
    "Shields", "Armors", "Helmets", "Visors", "Scanners",
    "Sensors", "Radars", "Sonars", "Lidars", "Cameras",
    "Monitors", "Screens", "Displays", "Terminals", "Consoles",
    "Keyboards", "Mice", "Controllers", "Joysticks", "Gamepads",
    "Buttons", "Switches", "Levers", "Knobs", "Dials", "Sliders"
];
export const generateGameName = () => {
    const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
    const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
    return `${adj} ${noun}`;
};
