import { Protobuf } from "@meshtastic/core";
import { ROLE_OPTIONS, ADVANCED_ROLES, roleLabel, isDangerousRole } from "./roles";
import { CASARES_LIBRE, checkNetwork, isPublicChannel } from "./network";
import { isFirmwareSupported } from "./firmware";
import { validateLongName, validateShortName } from "./names";
import { describeBattery, describeChannelUse, regionLabel, modemPresetLabel } from "./describe";
import { loraConfig, primaryChannel } from "../test/fixtures";

const Role = Protobuf.Config.Config_DeviceConfig_Role;
const Region = Protobuf.Config.Config_LoRaConfig_RegionCode;
const Preset = Protobuf.Config.Config_LoRaConfig_ModemPreset;

describe("roles", () => {
  test("opciones en orden, con la primera recomendada y CLIENT", () => {
    expect(ROLE_OPTIONS.map((o) => o.id)).toEqual(["llevo", "llevo-sin-repetir", "fijo-alto", "rastreador"]);
    expect(ROLE_OPTIONS.map((o) => o.role)).toEqual([Role.CLIENT, Role.CLIENT_MUTE, Role.ROUTER, Role.TRACKER]);
    expect(ROLE_OPTIONS[0].recommended).toBe(true);
    expect(ROLE_OPTIONS.filter((o) => o.recommended)).toHaveLength(1);
    expect(ROLE_OPTIONS[0].title).toBe("La llevo conmigo y mando mensajes desde el celu");
  });
  test("fijo-alto trae el aviso de no saturar la red", () => {
    expect(ROLE_OPTIONS[2].warning).toBe("Solo para nodos fijos en lugares altos acordados con el resto de la red: demasiados routers saturan la red.");
  });
  test("roles avanzados", () => {
    expect(ADVANCED_ROLES).toEqual([Role.CLIENT_HIDDEN, Role.SENSOR, Role.TAK, Role.TAK_TRACKER, Role.LOST_AND_FOUND, Role.ROUTER_LATE]);
    expect(ADVANCED_ROLES).not.toContain(Role.REPEATER);
  });
  test("roleLabel y roles peligrosos", () => {
    expect(roleLabel(Role.CLIENT)).toBe("Uso personal (cliente)");
    expect(roleLabel(Role.REPEATER)).toMatch(/\S/);
    for (const r of Object.values(Role).filter((v) => typeof v === "number")) expect(roleLabel(r as number)).toMatch(/\S/);
    expect(isDangerousRole(Role.ROUTER)).toBe(true);
    expect(isDangerousRole(Role.ROUTER_LATE)).toBe(true);
    expect(isDangerousRole(Role.REPEATER)).toBe(true);
    expect(isDangerousRole(Role.CLIENT)).toBe(false);
  });
});

describe("red", () => {
  test("perfil CasaresLibre", () => {
    expect(CASARES_LIBRE).toMatchObject({ region: Region.US, modemPreset: Preset.LONG_FAST, hopLimit: 3 });
  });
  test("coincide → sin diferencias", () => {
    expect(checkNetwork(loraConfig(), primaryChannel())).toEqual([]);
  });
  test("región distinta → una diferencia legible", () => {
    expect(checkNetwork(loraConfig({ region: Region.ANZ }), primaryChannel())).toEqual([{ field: "region", expected: regionLabel(Region.US), actual: regionLabel(Region.ANZ) }]);
  });
  test("preset y saltos distintos", () => {
    expect(checkNetwork(loraConfig({ modemPreset: Preset.MEDIUM_FAST, hopLimit: 5 }), primaryChannel()).map((m) => m.field)).toEqual(["modemPreset", "hopLimit"]);
  });
});

describe("red: canal y frecuencia", () => {
  const fields = (l: any, c = primaryChannel()) => checkNetwork(loraConfig(l), c).map((m) => m.field);
  test("otra clave o nombre de canal → no coincide, sin mostrar la clave", () => {
    const d = checkNetwork(loraConfig(), primaryChannel([7, 7, 7, 7]));
    expect(d.map((m) => m.field)).toEqual(["channel"]);
    expect(JSON.stringify(d)).not.toMatch(/7|Bw/);
    expect(fields({}, primaryChannel([1], "Otro"))).toEqual(["channel"]);
    expect(fields({}, primaryChannel([]))).toEqual(["channel"]);
  });
  test("formas equivalentes del canal por defecto coinciden", () => {
    const full = [0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, 0x01];
    expect(fields({}, primaryChannel(full, "LongFast"))).toEqual([]);
  });
  test("ajustes de radio a mano o frecuencia fija → no coincide", () => {
    expect(fields({ usePreset: false })).toEqual(["modemPreset"]);
    expect(fields({ overrideFrequency: 915.5 })).toEqual(["frequency"]);
    expect(fields({ channelNum: 7 })).toEqual(["frequency"]);
    expect(fields({ channelNum: 20 })).toEqual([]);
  });
});

describe("firmware", () => {
  test.each([["2.7.26.54e0d8d", true], ["2.7.0", true], ["3.0.0", true], ["2.6.11.60ec05e", false], ["", false], ["abc", false]])("%s → %s", (v, ok) => {
    expect(isFirmwareSupported(v as string)).toBe(ok);
  });
});

describe("nombres", () => {
  test("corto", () => {
    expect(validateShortName("")).not.toBeNull();
    expect(validateShortName("PRU")).toBeNull();
    expect(validateShortName("ABCD")).toBeNull();
    expect(validateShortName("ABCDE")).not.toBeNull();
    expect(validateShortName("🔥")).toBeNull();
    expect(validateShortName("🔥🔥")).not.toBeNull();
    expect(validateShortName("   ")).not.toBeNull();
  });
  test("largo", () => {
    expect(validateLongName("Placa de Prueba")).toBeNull();
    expect(validateLongName("x".repeat(39))).toBeNull();
    expect(validateLongName("x".repeat(40))).not.toBeNull();
    expect(validateLongName("ñ".repeat(20))).not.toBeNull();
    expect(validateLongName("")).not.toBeNull();
  });
});

describe("textos", () => {
  test("batería", () => {
    expect(describeBattery({ level: 101, voltage: 4.259 })).toBe("Enchufada (4,26 V)");
    expect(describeBattery({ level: 15, voltage: 3.5 })).toContain("baja");
    expect(describeBattery({ level: 80, voltage: 4.0 })).toBe("80 %");
    expect(describeBattery(undefined)).toBe("Sin datos");
  });
  test("uso del canal", () => {
    expect(describeChannelUse(3.4)).toContain("tranquila");
    expect(describeChannelUse(30)).toContain("ocupada");
    expect(describeChannelUse(undefined)).toBe("Sin datos");
  });
  test("etiquetas de región y preset", () => {
    expect(regionLabel(Region.US)).toContain("US");
    for (const r of Object.values(Region).filter((v) => typeof v === "number")) expect(regionLabel(r as number)).toMatch(/^.+ \([A-Z0-9_]+\)$/);
    expect(modemPresetLabel(Preset.LONG_FAST)).toContain("LONG_FAST");
  });
});

test("isPublicChannel: sin clave, clave corta o la de fábrica son públicas; el secundario vacío hereda", () => {
  const ch = (role: number, psk: number[]) => ({ role, settings: { psk: new Uint8Array(psk) } }) as any;
  const own = new Array(32).fill(7);
  expect(isPublicChannel(ch(1, []))).toBe(true);
  expect(isPublicChannel(ch(1, [1]))).toBe(true);
  expect(isPublicChannel(ch(1, [0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, 0x01]))).toBe(true);
  expect(isPublicChannel(ch(1, own))).toBe(false);
  expect(isPublicChannel(ch(2, []), ch(1, own))).toBe(false);
  expect(isPublicChannel(ch(2, []), ch(1, [1]))).toBe(true);
});

describe("frecuencia según el modo", () => {
  const P = Protobuf.Config.Config_LoRaConfig_ModemPreset;
  const profile = (modemPreset: number, channelNum = 0, name = "") => ({ ...CASARES_LIBRE, modemPreset, channelNum, primary: { name, psk: new Uint8Array([1]) } as any });
  const fields = (l: object, c: any, p: any) => checkNetwork(loraConfig(l), c, p).map((m) => m.field);
  test.each([[P.LONG_FAST, 20], [P.MEDIUM_FAST, 45], [P.MEDIUM_SLOW, 52], [P.SHORT_FAST, 68]])("modo %i: el automático equivale al %i", (modemPreset, channelNum) => {
    expect(fields({ modemPreset, channelNum }, primaryChannel(), profile(modemPreset))).toEqual([]);
    expect(fields({ modemPreset, channelNum: channelNum + 1 }, primaryChannel(), profile(modemPreset))).toEqual(["frequency"]);
  });
  test("20 no es el automático fuera de LongFast", () => {
    expect(fields({ modemPreset: P.MEDIUM_FAST, channelNum: 20 }, primaryChannel(), profile(P.MEDIUM_FAST))).toEqual(["frequency"]);
  });
  test("sin nombre, el canal se llama como el modo", () => {
    expect(fields({ modemPreset: P.MEDIUM_FAST }, primaryChannel([1], "LongFast"), profile(P.MEDIUM_FAST))).toContain("channel");
    expect(fields({ modemPreset: P.MEDIUM_FAST }, primaryChannel([1], "MediumFast"), profile(P.MEDIUM_FAST))).toEqual([]);
  });
});
test("las otras claves conocidas de Meshtastic y una vacía no son privadas", () => {
  const full = [0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69];
  expect(isPublicChannel(primaryChannel([...full, 5]))).toBe(true);
  expect(isPublicChannel(primaryChannel(new Array(32).fill(0)))).toBe(true);
  expect(isPublicChannel(primaryChannel(new Array(32).fill(7)))).toBe(false);
});
