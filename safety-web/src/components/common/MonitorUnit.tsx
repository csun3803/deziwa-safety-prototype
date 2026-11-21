import { sceneStillSrc } from "@/lib/evidence";
import type { CameraItem } from "@/types/safety";

/** app.js renderMonitor 的 React 版：场景静帧 + 通道信息条，供附近实时画面与放大弹窗复用 */
export function MonitorUnit({
  cam,
  active = false,
  layout = "default",
}: {
  cam?: CameraItem | null;
  active?: boolean;
  layout?: "default" | "feed" | "tile";
}) {
  if (!cam) {
    return <div className="monitor is-off"><span>未选摄像头</span><b>请从左侧选择通道</b></div>;
  }
  const still = sceneStillSrc({ cam, seed: cam.id });
  const sceneStyle = { backgroundImage: `url('${still.src}')`, backgroundPosition: still.pos };
  const feedBar = (main: string, sub: string) => (
    <div className="monitor-feed-bar">
      <span className="monitor-feed-name">{main}</span>
      <span className="monitor-feed-meta">{sub}</span>
    </div>
  );
  const online = Boolean(cam.online);

  if (layout === "feed" || layout === "tile") {
    const off = online ? "" : " is-off";
    return (
      <div className={`monitor-unit monitor-unit--${layout}${active ? " is-on" : ""}${off}`}>
        <div className={`monitor-view has-scene${off}`} style={sceneStyle} />
        {online
          ? feedBar(cam.name, layout === "feed"
            ? `${[cam.code || cam.id, cam.area].filter(Boolean).join(" · ")} · LIVE`
            : "LIVE")
          : feedBar(cam.name, "离线")}
      </div>
    );
  }
  if (!online) {
    return (
      <div className={`monitor is-off has-scene${active ? " is-on" : ""}`} style={sceneStyle}>
        <span>{cam.name} · {cam.code || cam.id}</span>
        <b>通道离线，不能当误报依据</b>
        <p>保留抓拍和录像入口，稍后再调。</p>
      </div>
    );
  }
  return (
    <div className={`monitor has-scene${active ? " is-on" : ""}`} style={sceneStyle}>
      <span>{cam.name} · {cam.code || cam.id}</span>
      <b>LIVE</b>
      <p>{cam.area || ""}　朝向 {cam.heading}°</p>
    </div>
  );
}
