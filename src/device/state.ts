import { Protobuf, Types } from "@meshtastic/core";

export type ConnStatus = "desconectado" | "conectando" | "configurando" | "listo";

export interface BoardState {
  status: ConnStatus;
  myNodeNum?: number;
  owner?: { longName: string; shortName: string };
  deviceConfig?: Protobuf.Config.Config_DeviceConfig;
  loraConfig?: Protobuf.Config.Config_LoRaConfig;
  metadata?: { firmwareVersion: string; hwModel: string };
  /** level 101 = enchufada */
  battery?: { level: number; voltage: number };
  channelUtilization?: number;
  nodeCount: number;
  primaryChannel?: Protobuf.Channel.Channel;
  lastError?: string;
  /** Nodos vistos (interno: para contar sin duplicar y resolver el propio). */
  nodes: Record<number, Protobuf.Mesh.NodeInfo>;
}

export const initialState: BoardState = { status: "desconectado", nodeCount: 0, nodes: {} };

export type BoardEvent =
  | { kind: "status"; status: Types.DeviceStatusEnum }
  | { kind: "myNodeInfo"; info: Protobuf.Mesh.MyNodeInfo }
  | { kind: "config"; config: Protobuf.Config.Config }
  | { kind: "nodeInfo"; node: Protobuf.Mesh.NodeInfo }
  | { kind: "channel"; channel: Protobuf.Channel.Channel }
  | { kind: "metadata"; metadata: Protobuf.Mesh.DeviceMetadata }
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

export function reduce(state: BoardState, ev: BoardEvent): BoardState {
  switch (ev.kind) {
    case "status":
      return { ...state, status: statusFrom(ev.status, state.status) };
    case "myNodeInfo":
      return withOwnNode({ ...state, myNodeNum: ev.info.myNodeNum });
    case "nodeInfo": {
      const nodes = { ...state.nodes, [ev.node.num]: ev.node };
      return withOwnNode({ ...state, nodes, nodeCount: Object.keys(nodes).length });
    }
    case "config": {
      const v = ev.config.payloadVariant;
      if (v.case === "device") return { ...state, deviceConfig: v.value };
      if (v.case === "lora") return { ...state, loraConfig: v.value };
      return state;
    }
    case "channel":
      return ev.channel.role === Protobuf.Channel.Channel_Role.PRIMARY ? { ...state, primaryChannel: ev.channel } : state;
    case "metadata":
      return {
        ...state,
        metadata: {
          firmwareVersion: ev.metadata.firmwareVersion,
          hwModel: Protobuf.Mesh.HardwareModel[ev.metadata.hwModel] ?? String(ev.metadata.hwModel),
        },
      };
    case "error":
      return { ...state, lastError: ev.message };
  }
}
