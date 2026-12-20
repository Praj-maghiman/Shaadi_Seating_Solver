import type { Table, VenueState, Zone } from '../types';

export interface ChairSlot {
  index: number;
  x: number;
  z: number;
  yaw: number; // angle facing table center
  exitX: number;
  exitZ: number;
}

export interface TableLayout {
  table: Table;
  x: number;
  z: number;
  radius: number;
  chairRadius: number;
  chairs: ChairSlot[];
  displaySection: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE';
}

export interface HeaterPos {
  id: string;
  x: number;
  z: number;
}

export interface ZoneBounds {
  id: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE';
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
}

export interface VenueLayout {
  tables: Record<string, TableLayout>;
  tableList: TableLayout[];
  heaters: HeaterPos[];
  zones: Record<'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE', ZoneBounds>;
  hallWidth: number;
  hallDepth: number;
  stageCenterZ: number;
  stageWidth: number;
  stageDepth: number;
  entranceZ: number;
  aisleWidth: number;
  crossAisleZ: number;
  southAisleZ: number;
}

function sortTablesDeterministically(tables: Table[]): Table[] {
  return [...tables].sort((a, b) => a.table_id.localeCompare(b.table_id, undefined, { numeric: true }));
}

function buildChairSlots(x: number, z: number, capacity: number, chairRadius: number): ChairSlot[] {
  const slots: ChairSlot[] = [];
  const count = Math.max(1, capacity);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const cx = x + Math.cos(angle) * chairRadius;
    const cz = z + Math.sin(angle) * chairRadius;
    // Exit point slightly further out from the chair
    const ex = x + Math.cos(angle) * (chairRadius + 0.95);
    const ez = z + Math.sin(angle) * (chairRadius + 0.95);
    // Face inward toward (x, z): Three.js +Z forward faces atan2(dx, dz)
    const yaw = Math.atan2(x - cx, z - cz);
    slots.push({ index: i, x: cx, z: cz, yaw, exitX: ex, exitZ: ez });
  }
  return slots;
}

/**
 * Dynamically computes a collision-free, symmetric 3D Indian wedding hall layout
 * from any backend VenueState without hardcoding table counts or capacities.
 */
export function computeVenueLayout(state: VenueState): VenueLayout {
  const heatedTables = sortTablesDeterministically(
    state.tables.filter((t) => t.zone === 'HEATED' && !t.is_flex_table),
  );
  const mainTables = sortTablesDeterministically(
    state.tables.filter((t) => t.zone === 'MAIN_HALL' && !t.is_flex_table),
  );
  const draughtyTables = sortTablesDeterministically(
    state.tables.filter((t) => t.zone === 'ENTRANCE_DRAUGHTY' && !t.is_flex_table),
  );
  const reserveTables = sortTablesDeterministically(
    state.tables.filter((t) => t.is_flex_table),
  );

  const spacingX = 5.4;
  const spacingZ = 5.4;
  const centralAisleHalf = 2.4; // 4.8m wide grand central aisle

  // Determine how many columns per half (left/right of central aisle)
  const mainColsPerSide = mainTables.length >= 16 ? 3 : mainTables.length >= 6 ? 2 : 1;
  const heatedColsPerSide = heatedTables.length >= 8 ? 3 : heatedTables.length >= 4 ? 2 : 1;
  const colsPerSide = Math.max(mainColsPerSide, heatedColsPerSide, 2);

  const halfHallWidth = centralAisleHalf + colsPerSide * spacingX + 2.4;
  const hallWidth = Math.max(26, halfHallWidth * 2);

  const stageDepth = 4.6;
  const stageWidth = Math.min(hallWidth - 6, 16);

  // Layout Z coordinates from North (negative Z, stage) to South (positive Z, entrance)
  const heatedRows = Math.max(1, Math.ceil(heatedTables.length / (colsPerSide * 2)));
  const mainRows = Math.max(1, Math.ceil(mainTables.length / (colsPerSide * 2)));
  const southCols = Math.max(2, Math.ceil(Math.max(draughtyTables.length, reserveTables.length) / 2));
  const southRows = Math.max(
    1,
    Math.ceil(Math.max(draughtyTables.length, reserveTables.length) / southCols),
  );

  const stageFrontZ = -((heatedRows + mainRows + southRows) * spacingZ + stageDepth + 8) / 2 + stageDepth;
  const stageCenterZ = stageFrontZ - stageDepth / 2 - 0.8;

  const heatedStartZ = stageFrontZ + 3.6;
  const mainStartZ = heatedStartZ + heatedRows * spacingZ + 1.6;
  const crossAisleZ = mainStartZ + Math.floor(mainRows / 2) * spacingZ - spacingZ / 2;
  const southAisleZ = mainStartZ + mainRows * spacingZ + 1.2;
  const southStartZ = southAisleZ + 3.0;
  const entranceZ = southStartZ + (southRows - 1) * spacingZ + 4.4;
  const hallDepth = entranceZ - (stageCenterZ - stageDepth / 2 - 1.5);

  const tables: Record<string, TableLayout> = {};
  const tableList: TableLayout[] = [];

  const placeInBilateralGrid = (
    list: Table[],
    startZ: number,
    colsSide: number,
    displaySection: TableLayout['displaySection'],
    addCrossAisleOffset = false,
  ) => {
    const rowCap = colsSide * 2;
    list.forEach((table, idx) => {
      const row = Math.floor(idx / rowCap);
      const colInRow = idx % rowCap;
      const isLeft = colInRow < colsSide;
      const sideCol = isLeft ? colsSide - 1 - colInRow : colInRow - colsSide;
      const xSign = isLeft ? -1 : 1;
      const x = xSign * (centralAisleHalf + spacingX * 0.55 + sideCol * spacingX);
      const crossOffset = addCrossAisleOffset && row >= Math.floor(mainRows / 2) && mainRows >= 3 ? 1.8 : 0;
      const z = startZ + row * spacingZ + crossOffset;
      const radius = table.capacity >= 10 ? 1.28 : table.capacity >= 8 ? 1.15 : 1.02;
      const chairRadius = radius + 0.62;
      const layout: TableLayout = {
        table,
        x,
        z,
        radius,
        chairRadius,
        chairs: buildChairSlots(x, z, table.capacity, chairRadius),
        displaySection,
      };
      tables[table.table_id] = layout;
      tableList.push(layout);
    });
  };

  placeInBilateralGrid(heatedTables, heatedStartZ, colsPerSide, 'HEATED');
  placeInBilateralGrid(mainTables, mainStartZ, colsPerSide, 'MAIN_HALL', true);

  // Place Draughty Entrance tables in South-West quadrant
  const placeQuadrant = (
    list: Table[],
    isLeft: boolean,
    startZ: number,
    displaySection: TableLayout['displaySection'],
  ) => {
    const cols = Math.min(2, Math.max(1, list.length));
    list.forEach((table, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const xSign = isLeft ? -1 : 1;
      const x = xSign * (centralAisleHalf + 2.8 + col * 4.8);
      const z = startZ + row * 4.8;
      const radius = table.capacity >= 10 ? 1.25 : 1.08;
      const chairRadius = radius + 0.6;
      const layout: TableLayout = {
        table,
        x,
        z,
        radius,
        chairRadius,
        chairs: buildChairSlots(x, z, table.capacity, chairRadius),
        displaySection,
      };
      tables[table.table_id] = layout;
      tableList.push(layout);
    });
  };

  placeQuadrant(draughtyTables, true, southStartZ, 'ENTRANCE_DRAUGHTY');
  placeQuadrant(reserveTables, false, southStartZ, 'RESERVE');

  // Standing patio heaters along the heated zone
  const heaters: HeaterPos[] = [
    { id: 'HTR_1', x: -centralAisleHalf - 0.6, z: heatedStartZ - 1.4 },
    { id: 'HTR_2', x: centralAisleHalf + 0.6, z: heatedStartZ - 1.4 },
    { id: 'HTR_3', x: -halfHallWidth + 1.8, z: heatedStartZ + 1.2 },
    { id: 'HTR_4', x: halfHallWidth - 1.8, z: heatedStartZ + 1.2 },
  ];

  const heatedMaxZ = mainStartZ - 1.8;
  const mainMaxZ = southAisleZ + 0.6;

  const zones: VenueLayout['zones'] = {
    HEATED: {
      id: 'HEATED',
      label: 'Heated Indoor',
      minX: -halfHallWidth + 0.8,
      maxX: halfHallWidth - 0.8,
      minZ: stageFrontZ + 0.8,
      maxZ: heatedMaxZ,
      centerX: 0,
      centerZ: (stageFrontZ + 0.8 + heatedMaxZ) / 2,
    },
    MAIN_HALL: {
      id: 'MAIN_HALL',
      label: 'Main Hall',
      minX: -halfHallWidth + 0.8,
      maxX: halfHallWidth - 0.8,
      minZ: heatedMaxZ + 0.4,
      maxZ: mainMaxZ,
      centerX: 0,
      centerZ: (heatedMaxZ + 0.4 + mainMaxZ) / 2,
    },
    ENTRANCE_DRAUGHTY: {
      id: 'ENTRANCE_DRAUGHTY',
      label: 'Near Entrance / Draughty',
      minX: -halfHallWidth + 0.8,
      maxX: -centralAisleHalf - 0.4,
      minZ: southAisleZ + 0.8,
      maxZ: entranceZ - 0.6,
      centerX: (-halfHallWidth + 0.8 - centralAisleHalf - 0.4) / 2,
      centerZ: (southAisleZ + 0.8 + entranceZ - 0.6) / 2,
    },
    RESERVE: {
      id: 'RESERVE',
      label: 'Reserve Flex Tables',
      minX: centralAisleHalf + 0.4,
      maxX: halfHallWidth - 0.8,
      minZ: southAisleZ + 0.8,
      maxZ: entranceZ - 0.6,
      centerX: (centralAisleHalf + 0.4 + halfHallWidth - 0.8) / 2,
      centerZ: (southAisleZ + 0.8 + entranceZ - 0.6) / 2,
    },
  };

  return {
    tables,
    tableList,
    heaters,
    zones,
    hallWidth,
    hallDepth,
    stageCenterZ,
    stageWidth,
    stageDepth,
    entranceZ,
    aisleWidth: centralAisleHalf * 2,
    crossAisleZ,
    southAisleZ,
  };
}

export function getZoneLabel(zone: Zone): string {
  switch (zone) {
    case 'HEATED':
      return 'Heated Indoor';
    case 'MAIN_HALL':
      return 'Main Hall';
    case 'ENTRANCE_DRAUGHTY':
      return 'Near Entrance / Draughty';
  }
}
