// 圣诞装饰的开关。装饰的 HTML 一直在页面里，默认藏着；<head> 里的脚本在渲染前按日期给 <html> 加 data-xmas，
// 所以静态页面不会先显示普通版再跳成圣诞版。12 月 20–26 日（玩家手机时间）自动显示，其他日子自动隐藏。
// 预览：网址加 ?xmas=1 强制打开，?xmas=0 强制关闭。
export const XMAS_SCRIPT = `(function(){try{var d=new Date(),q=new URLSearchParams(location.search).get("xmas");if(q?q!=="0":d.getMonth()===11&&d.getDate()>=20&&d.getDate()<=26)document.documentElement.setAttribute("data-xmas","1")}catch(e){}})()`;
