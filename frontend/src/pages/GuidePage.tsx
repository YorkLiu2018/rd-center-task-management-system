import {
  BarChart3,
  BookOpen,
  Briefcase,
  ClipboardList,
  Clock3,
  Gauge,
  LayoutGrid,
  ListTodo,
  Mail,
  Settings,
  ShieldCheck,
  StickyNote,
  Users,
  Workflow,
} from 'lucide-react';
import { PageHeader } from '../components/ui';
import { statusLabel, transitionLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

const MODULE_GUIDES = [
  {
    icon: LayoutGrid,
    title: '敏捷看板',
    intro: '每日站会、晚会或随时拉起的短会，都可以用敏捷看板按人过任务。',
    points: [
      '左侧按部门分组展示全员，可搜索姓名或科室、按部门筛选，点击任一成员查看其个人看板',
      '工时账本展示今日 / 本周计划工时与实际工时；阻塞任务高亮并累计已阻塞时长',
      '四列看板（待开始 / 进行中 / 已阻塞 / 已完成）支持拖拽流转：待开始只能进入进行中，标记阻塞必须填写原因',
      '点击任务卡片查看详情与流转记录；负责人可在卡片上快捷记工时',
      '左侧人员列表支持「高级查询」：按科室、角色、是否有阻塞、是否我的直接 / 间接下属筛选人员',
      '页面滚动时顶部标题固定；下方个人趋势图支持按日 / 周 / 月 / 年查看历史与当前任务和工时曲线',
      '看板任务区下方提供独立的「会议纪要与待办」看板：展示选中成员名下全部会议待办（负责人可维护编辑进展直至关闭），并同步呈现其直接 / 间接下属的待办进展和相关会议纪要',
      '看板读取物化快照，后台每 60 秒刷新；也可点击「刷新快照」立即刷新（范围按角色）',
    ],
  },
  {
    icon: StickyNote,
    title: '会议纪要',
    intro: '按部门、科室、项目组及其它类型记录会议纪要与待办，待办可挂给成员或团队成员并跟踪至关闭。',
    points: [
      '支持按日 / 月 / 季 / 年 / 任意时段（最长约 10 年）查询会议纪要与待办，支持按会议类型、部门、科室、项目、待办负责人、待办状态与关键词高级查询',
      '新建会议可记录主题、类型、日期、地点、参会人员、会议内容与决议；创建后在会议卡片中「添加待办」，可按部门 / 科室 / 项目 / 关键词筛选团队成员，一键全选或勾选多人自动生成待办',
      '待办负责人、会议创建者或管理员可维护待办内容、截止日期、进展说明与状态（待处理 / 处理中 / 已完成 / 已关闭）；关闭后待办锁定，仅创建者或管理员可重新打开',
      '待办进展会显示在负责人本人（可维护）及其 N+1 直接领导、N+2 间接领导的敏捷看板独立会议纪要与待办看板中',
      '筛选结果支持一键导出 Excel（会议纪要、待办事项、待办进展三个工作表）与 Word（.docx）报告',
    ],
  },
  {
    icon: ListTodo,
    title: '任务管理',
    intro: '统一创建、分派、筛选和维护任务，任务归属部门、科室由负责人决定。',
    points: [
      '点击「新建任务」填写标题、描述、负责人、所属项目（可选）、计划工时与截止日期；成员只能为自己创建任务',
      '工具栏支持关键词模糊搜索（标题 / 描述 / 负责人 / 部门 / 科室 / 项目）、部门与负责人远程搜索',
      '展开「高级查询」可按负责人姓名 / 账号模糊、部门名称模糊、科室、项目、状态多选、截止日期范围、是否逾期组合筛选',
      '已有工时记录的任务不能删除，请将状态流转为已完成',
      '父任务必须与负责人属于同一部门且不能形成循环',
    ],
  },
  {
    icon: Clock3,
    title: '工时日志',
    intro: '工时日志是系统工时的唯一真相源。',
    points: [
      '只能为自己负责的任务填报工时，工时日期不能晚于今天',
      '单条工时 0.25–24 小时且为 0.25 的倍数，同一成员单日合计不超过 24 小时',
      '新增、修改或删除工时后，数据库触发器即时重算任务实际工时，并同步更新敏捷看板与工时汇总',
      '支持按任务、备注、成员、部门、科室关键词模糊搜索，以及成员 / 部门 / 科室 / 项目 / 日期筛选；「高级查询」可按成员姓名 / 账号模糊、部门名称模糊与工时区间筛选',
    ],
  },
  {
    icon: BarChart3,
    title: '工时汇总',
    intro: '按日 / 周 / 月汇总实际工时（来源：work_logs）。',
    points: [
      '支持按部门与成员筛选，展示区间总工时、工时记录数、参与人数与峰值区间；「高级查询」可按科室、项目、成员姓名 / 账号模糊与部门名称模糊筛选',
      '提供柱状图与数据表两种视图，展示成员工时分布与占比',
      '单次查询范围不能超过 366 天',
    ],
  },
  {
    icon: Gauge,
    title: '负荷管理',
    intro: '将科室、项目组、部门等任意成员组合成分组，对比全员计划与实际工时负荷并辅助任务分配。',
    points: [
      '点击「新建分组」可按科室、项目组、部门或任意名称建组；在「管理成员」中按关键词、部门、科室、项目、角色筛选成员后批量添加到分组',
      '支持按日、按月、按季、按年、任意时段对比计划工时、实际工时与任务数，并可按分组、部门、科室、项目进一步筛选；「高级查询」可按成员姓名 / 账号 / 部门 / 科室模糊以及直接 / 间接领导筛选',
      '颜色阈值：低于 9 小时为绿色（偏低），9–10 小时为正常，超过 10 小时为橙色（偏高），超过 13 小时为红色（超负荷）；月 / 季 / 年 / 任意时段按区间日均工时判定',
      '「负荷对比」视图展示全员工时与任务数对比以及按周期矩阵；「负荷看板」默认按负荷严重程度自动排序，便于合理分配任务',
      '计划工时与敏捷看板口径一致（未完成任务剩余工时按工作日均摊到截止日）；实际工时来自工时日志',
    ],
  },
  {
    icon: ClipboardList,
    title: '系统报表',
    intro: '按部门、科室、项目、人员、角色筛选，查看任务与工时趋势及明细并一键导出。',
    points: [
      '支持按日 / 按月 / 按年 / 自由日期选择范围；任务按截止日期归集，工时按日志日期归集',
      '明细支持按周期、按部门、按科室、按项目、按成员查看',
      '「高级查询」支持成员姓名 / 账号模糊与部门名称模糊匹配；支持一键导出 Excel（8 个工作表，含任务与工时明细）与 PDF（A4 横向报告），导出内容与当前筛选条件一致',
      '按日 / 自由日期范围不超过 366 天；按月 / 按年范围不超过 1825 天',
    ],
  },
  {
    icon: Settings,
    title: '系统配置',
    intro: '管理员在此维护组织、客户项目与展示信息，所有下拉选项与报表维度均读取此处配置。',
    points: [
      '部门管理 / 科室管理：维护名称、排序与启停；存在启用成员时不能停用部门或科室',
      '部门、科室与项目管理均支持关键词搜索定位条目，勾选 / 全选查询结果 / 反选后批量启用、批量停用或批量设置排序值（0-9999）',
      '项目管理：以项目为单位整体配置客户名称、项目代号、项目编号；配置后创建任务时可选择项目，并在任务、看板、工时日志、负荷管理与系统报表中关联显示',
      '联系信息：配置「联系我们」与登录页展示的开发者姓名与邮箱',
      '角色与口径说明：查看角色权限与固定口径（只读）',
    ],
  },
  {
    icon: Users,
    title: '成员管理',
    intro: '管理员维护成员账号、部门、科室与角色，并可为任意成员修改或复位密码。',
    points: [
      '支持按姓名 / 账号 / 部门 / 科室模糊搜索，并按部门、科室、角色、账号状态筛选与分页；「高级查询」可按直接领导、间接领导与所属项目筛选',
      '每位成员可配置 N+1 直接领导与 N+2 间接领导（不能是本人）；领导可在敏捷看板查看下属的会议纪要与待办进展',
      '支持勾选本页、全选筛选结果、反选与清空选择后「批量修改」：可一次调整部门与科室、角色、启用状态、直接领导与间接领导',
      '新增成员必须选择所属部门与科室并设置初始密码；调整部门或科室会同步更新该成员历史任务、工时与看板归属',
      '点击钥匙图标可指定新密码或复位为 12 位临时密码；修改 / 复位后该成员旧登录状态立即失效',
      '系统始终至少保留一名启用管理员，且不能停用当前登录的管理员账号',
    ],
  },
  {
    icon: Briefcase,
    title: '项目与皮肤语言',
    intro: '项目贯穿任务、看板、工时与报表；界面支持三套皮肤与中英文切换。',
    points: [
      '项目由管理员在「系统配置 → 项目管理」配置客户名称、项目代号、项目编号，以项目为单位整体维护',
      '侧栏底部可切换「松墨 / 海盐 / 暖砂」三套皮肤与中文 / English 界面，偏好自动保存在浏览器',
      '「联系我们」展示系统开发者姓名与邮箱，并同步显示在登录页底部',
    ],
  },
];

export function GuidePage() {
  const { t } = useI18n();
  const steps = [
    { title: t('管理员完成基础配置'), desc: t('在「系统配置」维护部门、科室与客户项目，在「成员管理」创建成员并配置部门、科室、角色与 N+1 / N+2 领导。') },
    { title: t('创建与分派任务'), desc: t('在「任务管理」新建任务，选择负责人、所属项目、计划工时与截止日期；状态从「待开始」起步。') },
    { title: t('站会流转与协作'), desc: t('在「敏捷看板」按人过任务：拖拽卡片变更状态，阻塞必须填写原因；在「会议纪要」记录短会与待办并挂给成员，待办进度在负责人及直接 / 间接领导看板独立看板呈现。') },
    { title: t('汇总与分析调配'), desc: t('通过「工时汇总」「负荷管理」「系统报表」查看工时和负荷，按需一键导出 Excel / PDF，合理调配全员任务。') },
  ];

  return (
    <div className="page guide-page">
      <PageHeader
        title={t('使用说明')}
        description={t('研发中心北辰管理系统的角色、核心工作流、任务状态机与各模块操作指南。')}
      />

      <section className="panel guide-section" aria-label={t('快速入门')}>
        <header className="panel-head">
          <div>
            <h2 className="panel-title">
              <BookOpen size={16} aria-hidden="true" /> {t('快速入门')}
            </h2>
            <p className="panel-sub">{t('新成员或管理员可先按以下四步了解系统的核心使用路径。')}</p>
          </div>
        </header>
        <ol className="guide-steps">
          {steps.map((step, index) => (
            <li key={step.title} className="guide-step">
              <span className="guide-step-no">{index + 1}</span>
              <div>
                <p className="guide-step-title">{step.title}</p>
                <p className="guide-step-desc">{step.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel guide-section" aria-label={t('角色与权限')}>
        <header className="panel-head">
          <div>
            <h2 className="panel-title">
              <ShieldCheck size={16} aria-hidden="true" /> {t('角色与权限')}
            </h2>
            <p className="panel-sub">{t('系统采用最小角色模型：管理员、部门经理、成员。')}</p>
          </div>
        </header>
        <div className="guide-role-grid">
          <article className="guide-role-card">
            <span className="role-pill role-admin">{t('管理员')}</span>
            <p>{t('拥有全部部门数据与功能权限：维护成员、部门、科室、客户项目与联系信息；修改 / 复位任意成员密码；管理任意任务、工时与全量看板刷新。')}</p>
          </article>
          <article className="guide-role-card">
            <span className="role-pill role-manager">{t('部门经理')}</span>
            <p>{t('管理本部门任务（创建、改派、流转、删除）并刷新本部门看板；可查看与导出全员汇总、负荷和报表；维护自己的工时。')}</p>
          </article>
          <article className="guide-role-card">
            <span className="role-pill role-member">{t('成员')}</span>
            <p>{t('只能为自己创建任务，流转与维护自己负责的任务状态并填报工时；可查看全员敏捷看板、个人趋势、工时汇总、负荷管理、系统报表与使用说明。')}</p>
          </article>
        </div>
      </section>

      <section className="panel guide-section" aria-label={t('核心工作流')}>
        <header className="panel-head">
          <div>
            <h2 className="panel-title">
              <Workflow size={16} aria-hidden="true" /> {t('核心工作流')}
            </h2>
            <p className="panel-sub">{t('从基础配置、任务创建，到站会流转、工时沉淀与数据分析的端到端流程。')}</p>
          </div>
        </header>
        <div className="guide-flow-wrap">
          <div className="guide-flow" role="list" aria-label={t('核心工作流流程图')}>
            <div className="guide-flow-node" role="listitem">
              <span className="guide-flow-icon"><Settings size={16} aria-hidden="true" /></span>
              <strong>{t('系统配置')}</strong>
              <small>{t('部门 / 科室 / 项目')}</small>
            </div>
            <span className="guide-flow-arrow" aria-hidden="true">→</span>
            <div className="guide-flow-node" role="listitem">
              <span className="guide-flow-icon"><ListTodo size={16} aria-hidden="true" /></span>
              <strong>{t('创建任务')}</strong>
              <small>{t('负责人 / 项目 / 计划工时')}</small>
            </div>
            <span className="guide-flow-arrow" aria-hidden="true">→</span>
            <div className="guide-flow-node" role="listitem">
              <span className="guide-flow-icon"><LayoutGrid size={16} aria-hidden="true" /></span>
              <strong>{t('敏捷看板')}</strong>
              <small>{t('站会 / 短会 / 拖拽流转')}</small>
            </div>
            <span className="guide-flow-arrow" aria-hidden="true">→</span>
            <div className="guide-flow-node" role="listitem">
              <span className="guide-flow-icon"><StickyNote size={16} aria-hidden="true" /></span>
              <strong>{t('会议纪要')}</strong>
              <small>{t('纪要与待办挂到人')}</small>
            </div>
            <span className="guide-flow-arrow" aria-hidden="true">→</span>
            <div className="guide-flow-node" role="listitem">
              <span className="guide-flow-icon"><Clock3 size={16} aria-hidden="true" /></span>
              <strong>{t('工时日志')}</strong>
              <small>{t('work_logs 唯一真相源')}</small>
            </div>
            <span className="guide-flow-arrow" aria-hidden="true">→</span>
            <div className="guide-flow-node" role="listitem">
              <span className="guide-flow-icon"><Gauge size={16} aria-hidden="true" /></span>
              <strong>{t('汇总与负荷')}</strong>
              <small>{t('工时汇总 / 负荷管理')}</small>
            </div>
            <span className="guide-flow-arrow" aria-hidden="true">→</span>
            <div className="guide-flow-node" role="listitem">
              <span className="guide-flow-icon"><ClipboardList size={16} aria-hidden="true" /></span>
              <strong>{t('系统报表')}</strong>
              <small>{t('图表 / Excel / PDF 导出')}</small>
            </div>
          </div>
          <div className="guide-flow-side">
            <div className="guide-flow-note">
              <strong>{t('关键约束')}</strong>
              <ul>
                <li>{t('任务状态只能按下方状态机流转；标记阻塞必须填写原因并开始累计阻塞时长。')}</li>
                <li>{t('任务实际工时只由工时日志 work_logs 经数据库触发器汇总，任何接口不能直接改写。')}</li>
                <li>{t('任务按截止日期归集，工时按日志日期归集；计划工时按未完成任务剩余工时向工作日均摊。')}</li>
                <li>{t('敏捷看板读取物化快照（后台每 60 秒刷新），写操作后即时刷新相关成员快照。')}</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="panel guide-section" aria-label={t('任务状态机')}>
        <header className="panel-head">
          <div>
            <h2 className="panel-title">
              <Workflow size={16} aria-hidden="true" /> {t('任务状态迁移图')}
            </h2>
            <p className="panel-sub">{t('箭头表示允许的状态流转；未列出的流转会被系统拦截并提示可流转方向。')}</p>
          </div>
        </header>
        <div className="guide-state-wrap">
          <svg
            className="guide-state-svg"
            viewBox="0 0 860 380"
            role="img"
            aria-label={t('任务状态机：待开始 → 进行中 → 已完成；进行中可标记阻塞，阻塞可解除恢复进行中或退回待开始；进行中可退回待开始；已完成可重新打开为进行中')}
          >
            <defs>
              <marker id="guide-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" className="guide-svg-arrowhead" />
              </marker>
            </defs>

            {/* 创建入口 */}
            <circle cx="26" cy="196" r="7" className="guide-svg-start" />
            <line x1="33" y1="196" x2="66" y2="196" className="guide-svg-edge" markerEnd="url(#guide-arrow)" />
            <text x="22" y="224" className="guide-svg-edge-label">{t('创建任务')}</text>

            {/* 状态节点 */}
            <g className="guide-svg-node state-todo">
              <rect x="70" y="164" width="140" height="64" rx="16" />
              <text x="140" y="201" textAnchor="middle" className="guide-svg-state-text">{statusLabel('todo')}</text>
            </g>
            <g className="guide-svg-node state-in_progress">
              <rect x="330" y="164" width="140" height="64" rx="16" />
              <text x="400" y="201" textAnchor="middle" className="guide-svg-state-text">{statusLabel('in_progress')}</text>
            </g>
            <g className="guide-svg-node state-blocked">
              <rect x="330" y="42" width="140" height="64" rx="16" />
              <text x="400" y="79" textAnchor="middle" className="guide-svg-state-text">{statusLabel('blocked')}</text>
            </g>
            <g className="guide-svg-node state-done">
              <rect x="640" y="164" width="140" height="64" rx="16" />
              <text x="710" y="201" textAnchor="middle" className="guide-svg-state-text">{statusLabel('done')}</text>
            </g>

            {/* todo -> in_progress */}
            <path d="M 211 196 L 320 196" className="guide-svg-edge" markerEnd="url(#guide-arrow)" />
            <text x="266" y="186" textAnchor="middle" className="guide-svg-edge-label">{transitionLabel('todo', 'in_progress')}</text>

            {/* in_progress -> blocked */}
            <path d="M 380 163 L 380 116" className="guide-svg-edge" markerEnd="url(#guide-arrow)" />
            <text x="370" y="142" textAnchor="end" className="guide-svg-edge-label">{t('标记阻塞')}</text>
            <text x="370" y="131" textAnchor="end" className="guide-svg-edge-sublabel">{t('必须填写原因')}</text>

            {/* blocked -> in_progress */}
            <path d="M 425 116 L 425 163" className="guide-svg-edge" markerEnd="url(#guide-arrow)" />
            <text x="435" y="142" className="guide-svg-edge-label">{transitionLabel('blocked', 'in_progress')}</text>

            {/* in_progress -> todo */}
            <path d="M 330 214 L 222 214" className="guide-svg-edge" markerEnd="url(#guide-arrow)" />
            <text x="276" y="234" textAnchor="middle" className="guide-svg-edge-label">{transitionLabel('in_progress', 'todo')}</text>

            {/* blocked -> todo（经上方折线回到待开始顶部） */}
            <path d="M 330 74 L 140 74 L 140 152" className="guide-svg-edge guide-svg-edge-dashed" markerEnd="url(#guide-arrow)" />
            <text x="235" y="64" textAnchor="middle" className="guide-svg-edge-label">{transitionLabel('blocked', 'todo')}</text>

            {/* in_progress -> done */}
            <path d="M 471 196 L 629 196" className="guide-svg-edge" markerEnd="url(#guide-arrow)" />
            <text x="550" y="186" textAnchor="middle" className="guide-svg-edge-label">{transitionLabel('in_progress', 'done')}</text>

            {/* done -> in_progress */}
            <path d="M 710 229 C 710 304, 400 304, 400 240" className="guide-svg-edge" markerEnd="url(#guide-arrow)" />
            <text x="555" y="292" textAnchor="middle" className="guide-svg-edge-label">{transitionLabel('done', 'in_progress')}</text>

            {/* 说明 */}
            <text x="70" y="352" className="guide-svg-footnote">
              {t('说明：每次状态流转都会写入流转记录；进入阻塞时记录原因与开始时间，离开阻塞后清除当前阻塞状态但保留历史。')}
            </text>
          </svg>
        </div>
        <div className="guide-edge-table" role="table" aria-label={t('允许的状态流转清单')}>
          {[
            ['todo', 'in_progress', t('待开始只能进入进行中；标记阻塞或完成前必须先在「进行中」。')],
            ['in_progress', 'blocked', t('阻塞必须填写原因，系统开始累计已阻塞时长并高亮提醒。')],
            ['blocked', 'in_progress', t('解除阻塞后恢复进行中，阻塞原因与计时从看板移除但流转记录保留。')],
            ['in_progress', 'done', t('标记完成后任务进入已完成列并展示 14 天，不再计入后续计划工时。')],
            ['done', 'in_progress', t('需要返工时重新打开为进行中。')],
            ['blocked', 'todo', t('确认暂不处理时可退回待开始。')],
            ['in_progress', 'todo', t('暂停处理时可退回待开始。')],
          ].map(([fromStatus, toStatus, desc]) => (
            <div key={`${fromStatus}-${toStatus}`} className="guide-edge-row" role="row">
              <span className={`status-badge status-${fromStatus}`}>{statusLabel(fromStatus)}</span>
              <span className="guide-edge-arrow" aria-hidden="true">→</span>
              <span className={`status-badge status-${toStatus}`}>{statusLabel(toStatus)}</span>
              <span className="guide-edge-desc">{desc}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="guide-module-grid" aria-label={t('功能模块说明')}>
        {MODULE_GUIDES.map((module) => {
          const Icon = module.icon;
          return (
            <article key={module.title} className="panel guide-module-card">
              <header className="guide-module-head">
                <span className="guide-module-icon">
                  <Icon size={17} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="panel-title">{t(module.title)}</h2>
                  <p className="panel-sub">{t(module.intro)}</p>
                </div>
              </header>
              <ul className="guide-module-list">
                {module.points.map((point) => (
                  <li key={point}>{t(point)}</li>
                ))}
              </ul>
            </article>
          );
        })}
      </section>

      <section className="panel guide-section guide-faq" aria-label={t('常见问题')}>
        <header className="panel-head">
          <div>
            <h2 className="panel-title">{t('常见问题与注意事项')}</h2>
          </div>
        </header>
        <div className="guide-faq-grid">
          <div>
            <strong>{t('忘记密码怎么办？')}</strong>
            <p>{t('请联系管理员在「成员管理」中为你修改或复位密码；复位后使用临时密码登录，并尽快修改为自己的密码。')}</p>
          </div>
          <div>
            <strong>{t('为什么新建任务时选不到项目？')}</strong>
            <p>{t('项目需要管理员先在「系统配置 → 项目管理」中配置并保持启用，创建任务时才能选择对应项目。')}</p>
          </div>
          <div>
            <strong>{t('为什么有些任务不能删除？')}</strong>
            <p>{t('已有工时记录的任务不能删除，以避免工时数据与任务历史断链；请将任务标记为已完成。')}</p>
          </div>
          <div>
            <strong>{t('升级新版本会丢失已有数据吗？')}</strong>
            <p>{t('不会。升级只执行数据库增量迁移，不会清空或覆盖已有成员、任务、工时、项目与会议纪要；迁移前系统会自动备份数据库，Windows 安装包升级也会先备份。请使用 Windows 安装包覆盖安装或本地 upgrade-system.bat 升级，切勿执行开发测试用的数据重置脚本。')}</p>
          </div>
          <div>
            <strong>{t('会议待办为什么出现在领导的看板里？')}</strong>
            <p>{t('成员配置了 N+1 直接领导或 N+2 间接领导后，指派给该成员的会议待办会自动出现在对应领导敏捷看板的独立「会议纪要与待办」看板中，便于领导跟踪进展。')}</p>
          </div>
          <div>
            <strong>{t('为什么我改不了其他成员的任务？')}</strong>
            <p>{t('权限口径：管理员可管理全部任务，部门经理可管理本部门任务，成员只能操作自己负责的任务与工时。')}</p>
          </div>
        </div>
        <p className="guide-contact-hint">
          <Mail size={14} aria-hidden="true" />
          {t('更多问题可通过「联系我们」查看开发者联系方式。')}
        </p>
      </section>
    </div>
  );
}
