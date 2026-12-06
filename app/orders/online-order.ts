export const onlineOrderPrefix = "Online Store · Porosi online\n";

export function onlineOrderStatus(status: string) {
  switch (status) {
    case "NEW": return "Në pritje të konfirmimit";
    case "READY": return "E konfirmuar";
    case "DONE": return "E dërguar";
    default: return "Anuluar";
  }
}

