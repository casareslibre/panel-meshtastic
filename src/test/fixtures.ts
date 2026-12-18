// Datos de prueba inventados, con la forma de los de una placa real.
import type { Protobuf } from "@meshtastic/core";

export const MY_NUM = 1001;

export function nodeInfo(p: { num: number; longName?: string; shortName?: string; battery?: number; voltage?: number; channelUtilization?: number }): Protobuf.Mesh.NodeInfo {
  return {
    num: p.num,
    user: p.longName ? { longName: p.longName, shortName: p.shortName ?? "" } : undefined,
    deviceMetrics: p.battery !== undefined ? { batteryLevel: p.battery, voltage: p.voltage ?? 0, channelUtilization: p.channelUtilization ?? 0 } : undefined,
  } as unknown as Protobuf.Mesh.NodeInfo;
}

export function deviceConfig(fields: Partial<Protobuf.Config.Config_DeviceConfig> = {}): Protobuf.Config.Config_DeviceConfig {
  return { role: 0, nodeInfoBroadcastSecs: 10800, rebroadcastMode: 0, tzdef: "GMT3", ...fields } as unknown as Protobuf.Config.Config_DeviceConfig;
}

export function loraConfig(fields: Partial<Protobuf.Config.Config_LoRaConfig> = {}): Protobuf.Config.Config_LoRaConfig {
  return { usePreset: true, region: 1, modemPreset: 0, hopLimit: 3, txEnabled: true, txPower: 30, ...fields } as unknown as Protobuf.Config.Config_LoRaConfig;
}

export function config(kase: string, value: unknown): Protobuf.Config.Config {
  return { payloadVariant: { case: kase, value } } as unknown as Protobuf.Config.Config;
}

export function primaryChannel(psk: number[] = [1], name = ""): Protobuf.Channel.Channel {
  return { index: 0, role: 1, settings: { name, psk: new Uint8Array(psk) } } as unknown as Protobuf.Channel.Channel;
}

/** Paquete de radio con un mensaje de texto, como los que entrega la librería. */
export function textPacket(p: { id?: number; from?: number; to?: number; channel?: number; text?: string; rxTime?: number; emoji?: number; replyId?: number; hopStart?: number; hopLimit?: number; rxSnr?: number; rxRssi?: number; pkiEncrypted?: boolean } = {}): Protobuf.Mesh.MeshPacket {
  const { text = "hola", emoji = 0, replyId = 0, ...rest } = p;
  return {
    id: 1, from: 1002, to: 0xffffffff, channel: 0, rxTime: 100, rxSnr: 0, rxRssi: 0, hopStart: 0, hopLimit: 0, viaMqtt: false, pkiEncrypted: false, ...rest,
    payloadVariant: { case: "decoded", value: { portnum: 1, payload: new TextEncoder().encode(text), emoji, replyId, requestId: 0 } },
  } as unknown as Protobuf.Mesh.MeshPacket;
}
