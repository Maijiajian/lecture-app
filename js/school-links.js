// 学校常用入口（需要在 WebVPN 或统一身份认证登录后访问）
export const REPLAY_URL = 'https://video-jw-443.webvpn.scut.edu.cn/mobile/#/pages/liveCourse/index?tenant_code=21';

export const SCHOOL_LINKS = {
  replay: {
    name: '上课回放',
    url: REPLAY_URL,
    desc: '课堂录像回放中心（WebVPN）：按课程查看每节课的录制视频，缺课或没听懂可以回看。',
  },
  webvpn: { name: '学校 WebVPN', url: 'https://webvpn.scut.edu.cn/' },
  jw: {
    name: '教务管理系统',
    url: 'https://xsjw2018-jw.webvpn.scut.edu.cn/jwglxt/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151&layout=default',
  },
  ecourse: { name: '课程管理系统', url: 'https://ecourse.scut.edu.cn/web/gt/1/index.html?id=11048' },
};
