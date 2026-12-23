// 出だしが速く、ゆっくり止まる (EaseOutQuint)。全体の長さが450msでも、350msの時点で動きはほぼ終わっている。
export const easeOut = 'cubic-bezier(0.22, 1, 0.36, 1)';

export const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
