import { activeUpdateActivity } from "./updateActivity";
import { nativeUpdateActivity } from "./updateNativeActivity";

/** 自动大文件下载需避开对局与语音活动；原生检测不可用时同样延后。 */
export async function canStartBackgroundUpdateDownload(): Promise<boolean> {
  if (activeUpdateActivity()) return false;
  try {
    if (await nativeUpdateActivity()) return false;
    return !activeUpdateActivity();
  } catch {
    return false;
  }
}
