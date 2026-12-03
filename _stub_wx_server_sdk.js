
module.exports = {
  init: function(){},
  DYNAMIC_CURRENT_ENV: 'test',
  getWXContext: function(){ return { OPENID: 'openid_test' }; },
  database: function(){ return global.__fakeDb; }
};