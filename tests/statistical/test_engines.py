import asyncio
import pytest
from apps.backend.analysis import Spec,compute,prepare

TABLE=dict(cols=['측정','비교','그룹'],rows=[[str(x),str(y),g] for x,y,g in
    [(1,2,'서울'),(2,5,'부산'),(3,4,'부산'),(4,7,'서울'),(6,6,'부산'),(9,11,'서울'),('',2,'서울')]])


@pytest.mark.parametrize('method',['summary','correlation','regression','welch','onesample','paired','anova','capacity'])
def test_match(method):
    async def run(engine):
        spec=Spec(method=method,x=0,y=2 if method in ('anova','welch') else 1,engine=engine,limit=7)
        return await compute(TABLE,spec,asyncio.Event())
    a,b=[asyncio.run(run(engine)) for engine in ('R','Python')]
    assert a['n']==6 and a['excluded']==1
    assert a['metrics']==pytest.approx(b['metrics'],rel=1e-7,abs=1e-9)
    if method=='capacity':assert a['metrics']['p95']==8.25 and a['metrics']['above']==1
    if method=='summary':assert a['metrics']['mean']==pytest.approx(25/6)


def test_reject():
    for rows in ([['1']],[['2'],['2']]):
        with pytest.raises(ValueError): prepare(dict(cols=['x'],rows=rows),Spec(method='onesample',x=0))
