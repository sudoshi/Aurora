import { MonitorOff } from "lucide-react";

export function NoImages() {
  return (
    <p className="notice imaging-no-images"><MonitorOff size={16} aria-hidden="true" /><span>No images are stored for this study. Only studies indexed from Orthanc open in the viewer.</span></p>
  );
}
