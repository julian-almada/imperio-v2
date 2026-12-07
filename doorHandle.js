export const DOOR_PROFILE_ALLOWANCE = 30;
export const HANDLE_FINISHES = {
  black: { label: "Negro", color: "#242524", roughness: .52 },
  aluminum: { label: "Aluminio anodizado", color: "#aeb5b9", roughness: .4 },
  golden: { label: "Golden satinado", color: "#b49458", roughness: .47 }
};

export function doorPanelDimensions(width, height, hardware, lift = false) {
  const allowance = hardware === "manijon" ? DOOR_PROFILE_ALLOWANCE : 0;
  return {
    width: Math.max(1, width - (lift ? 0 : allowance)),
    height: Math.max(1, height - (lift ? allowance : 0))
  };
}
