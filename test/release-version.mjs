// 公开版本号同时用于公告和本地版的 System.Version 更新检查。
export const releaseFormat=/^[1-9]\d*\.(?:0|[1-9]\d*)(?:\.[1-9]\d*)?$/;
function parts(value){
  if(typeof value!=="string"||!releaseFormat.test(value))throw new Error("版本号应为 X.Y 或 X.Y.Z，修订号从 1 开始");
  const result=value.split(".").map(Number);
  if(result.some(n=>n>2147483647))throw new Error("版本号过大");
  return result;
}
export function compareVersion(left,right){
  const [a,b,c=0]=parts(left),[x,y,z=0]=parts(right);
  return a-x||b-y||c-z;
}
export function nextVersion(current,mode,given){
  const [major,minor,patch=0]=parts(current);
  let next;
  switch(mode){
    case "major":next=(major+1)+".0";break;
    case "minor":next=major+"."+(minor+1);break;
    case "patch":next=major+"."+minor+"."+(patch+1);break;
    case "set":next=given;break;
    default:throw new Error("用法：node test/bump-version.mjs [minor|major|patch|set X.Y[.Z]]");
  }
  parts(next);
  return next;
}
