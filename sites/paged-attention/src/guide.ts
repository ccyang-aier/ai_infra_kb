export const chapters = [
  ['fragmentation', '显存为什么放不下？'],
  ['paging', '把 KV Cache 分成块'],
  ['address', '用块表找到每个位置'],
  ['execution', '一次请求怎样执行'],
  ['prefix', '相同的前缀只算一次'],
  ['eviction', '从释放到淘汰'],
  ['scheduling', '当空闲块用完时'],
  ['window', '滑动窗口与混合模型'],
  ['summary', '回到最初的问题'],
] as const
