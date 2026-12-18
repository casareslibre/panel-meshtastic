import { Protobuf, Types } from "@meshtastic/core";
import type { PacketEvent } from "./packets";

export type ConnStatus = "desconectado" | "conectando" | "configurando" | "listo";

export type ConfigSection = "device" | "position" | "power" | "network" | "display" | "lora" | "bluetooth" | "security";
export type ModuleSection = "mqtt" | "serial" | "externalNotification" | "storeForward" | "rangeTest" | "telemetry" | "cannedMessage" | "audio" | "remoteHardware" | "neighborInfo" | "ambientLighting" | "detectionSensor" | "paxcounter";
export type SectionId = ConfigSection | ModuleSection;

export interface BoardState {
  status: ConnStatus;
  myNodeNum?: number;
  owner?: { longName: string; shortName: string };
  deviceConfig?: Protobuf.Config.Config_DeviceConfig;
  loraConfig?: Protobuf.Config.Config_LoRaConfig;
  /** Todos los ajustes, tal como los mandó la placa. */
  settings: Partial<Record<SectionId, any>>;
  /** Funciones que este firmware no trae, como bits de ExcludedModules. */
  excludedModules: number;
  metadata?: { firmwareVersion: string; hwModel: string };
  /** level 101 = enchufada */
  battery?: { level: number; voltage: number };
  channelUtilization?: number;
  nodeCount: number;
  primaryChannel?: Protobuf.Channel.Channel;
  lastError?: string;
  /** Nodos vistos (interno: para contar sin duplicar y resolver el propio). */
  nodes: Record<number, Protobuf.Mesh.NodeInfo>;
  /** Cuántas veces arrancó la placa. */
  rebootCount?: number;
  channels: Record<number, Protobuf.Channel.Channel>;
  /** Potencia del último paquete de cada placa: no viene en NodeInfo. */
  rssi: Record<number, number>;
}

export const initialState: BoardState = { status: "desconectado", nodeCount: 0, nodes: {}, channels: {}, rssi: {}, settings: {}, excludedModules: 0 };

export type BoardEvent =
  | { kind: "status"; status: Types.DeviceStatusEnum }
  | { kind: "myNodeInfo"; info: Protobuf.Mesh.MyNodeInfo }
  | { kind: "config"; config: Protobuf.Config.Config }
  | { kind: "moduleConfig"; config: Protobuf.ModuleConfig.ModuleConfig }
  | { kind: "nodeInfo"; node: Protobuf.Mesh.NodeInfo }
  | { kind: "channel"; channel: Protobuf.Channel.Channel }
  | { kind: "metadata"; metadata: Protobuf.Mesh.DeviceMetadata }
  | { kind: "user"; num: number; user: Protobuf.Mesh.User }
  | { kind: "position"; num: number; position: Protobuf.Mesh.Position }
  | { kind: "telemetry"; num: number; metrics: Protobuf.Telemetry.DeviceMetrics }
  | { kind: "favorite"; num: number; favorite: boolean }
  | PacketEvent
  | { kind: "error"; message: string };

const S = Types.DeviceStatusEnum;

function statusFrom(s: Types.DeviceStatusEnum, prev: ConnStatus): ConnStatus {
  switch (s) {
    case S.DeviceConnecting:
    case S.DeviceConnected:
    case S.DeviceReconnecting:
      return "conectando";
    case S.DeviceConfiguring:
      return "configurando";
    case S.DeviceConfigured:
      return "listo";
    case S.DeviceDisconnected:
      return "desconectado";
    default:
      return prev;
  }
}

/** Recalcula dueño, batería y uso del canal a partir del nodo propio. */
function withOwnNode(state: BoardState): BoardState {
  const me = state.myNodeNum !== undefined ? state.nodes[state.myNodeNum] : undefined;
  if (!me) return state;
  const next = { ...state };
  if (me.user) next.owner = { longName: me.user.longName, shortName: me.user.shortName };
  if (me.deviceMetrics) {
    next.battery = { level: me.deviceMetrics.batteryLevel ?? 0, voltage: me.deviceMetrics.voltage ?? 0 };
    next.channelUtilization = me.deviceMetrics.channelUtilization;
  }
  return next;
}

/** Cambia algunos datos de una placa, sumándola si no se conocía. */
function patchNode(state: BoardState, num: number, patch: Partial<Protobuf.Mesh.NodeInfo>): BoardState {
  const node = { ...state.nodes[num], num, ...patch } as Protobuf.Mesh.NodeInfo;
  const nodes = { ...state.nodes, [num]: node };
  return withOwnNode({ ...state, nodes, nodeCount: Object.keys(nodes).length });
}

export function reduce(state: BoardState, ev: BoardEvent): BoardState {
  switch (ev.kind) {
    case "status":
      return { ...state, status: statusFrom(ev.status, state.status) };
    case "myNodeInfo":
      return withOwnNode({ ...state, myNodeNum: ev.info.myNodeNum, rebootCount: ev.info.rebootCount });
    case "nodeInfo": {
      const lastHeard = Math.max(Math.min(ev.node.lastHeard ?? 0, Math.floor(Date.now() / 1000)), state.nodes[ev.node.num]?.lastHeard ?? 0);
      const nodes = { ...state.nodes, [ev.node.num]: { ...ev.node, lastHeard } };
      return withOwnNode({ ...state, nodes, nodeCount: Object.keys(nodes).length });
    }
    case "user":
      return patchNode(state, ev.num, { user: ev.user });
    case "position":
      // Sin coordenadas solo trae la hora: no borra la que ya se conocía.
      if (!ev.position.latitudeI && !ev.position.longitudeI) return state;
      return patchNode(state, ev.num, { position: ev.position });
    case "telemetry":
      return patchNode(state, ev.num, { deviceMetrics: ev.metrics });
    case "favorite":
      return patchNode(state, ev.num, { isFavorite: ev.favorite });
    case "heard": {
      const lastHeard = Math.floor(ev.at / 1000);
      if (lastHeard < (state.nodes[ev.num]?.lastHeard ?? 0)) return state;
      const next = patchNode(state, ev.num, {
        lastHeard,
        viaMqtt: ev.viaMqtt,
        ...(ev.snr !== undefined && { snr: ev.snr }),
        ...(ev.hops !== undefined && { hopsAway: ev.hops }),
      });
      return ev.rssi === undefined ? next : { ...next, rssi: { ...next.rssi, [ev.num]: ev.rssi } };
    }
    case "message":
    case "ack":
      return state; // los maneja messages.ts
    case "config": {
      const v = ev.config.payloadVariant;
      if (!v.case) return state;
      const next = { ...state, settings: { ...state.settings, [v.case]: v.value } };
      if (v.case === "device") next.deviceConfig = v.value;
      if (v.case === "lora") next.loraConfig = v.value;
      return next;
    }
    case "moduleConfig": {
      const v = ev.config.payloadVariant;
      return v.case ? { ...state, settings: { ...state.settings, [v.case]: v.value } } : state;
    }
    case "channel": {
      const channels = { ...state.channels, [ev.channel.index]: ev.channel };
      return ev.channel.role === Protobuf.Channel.Channel_Role.PRIMARY ? { ...state, channels, primaryChannel: ev.channel } : { ...state, channels };
    }
    case "metadata":
      return {
        ...state,
        excludedModules: ev.metadata.excludedModules ?? 0,
        metadata: {
          firmwareVersion: ev.metadata.firmwareVersion,
          hwModel: Protobuf.Mesh.HardwareModel[ev.metadata.hwModel] ?? String(ev.metadata.hwModel),
        },
      };
    case "error":
      return { ...state, lastError: ev.message };
  }
}
